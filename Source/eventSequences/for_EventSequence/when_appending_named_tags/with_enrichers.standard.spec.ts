// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { ChronicleClient, ChronicleOptions, EventSequenceId, EventTags, NamedTag, audience, eventType, tag } from '../../../index.js';
import type { EventTagEnricher } from '../../../index.js';

@eventType('delivery-requested')
@tag('static', 'shared')
class DeliveryRequested {
    @audience() destination = 'property';
}

@eventType('recipient-notified')
@audience()
class RecipientNotified {}

function clientWithEnricher(getTags: EventTagEnricher['getTags']) {
    const options = { discoveryPatterns: [], eventTagEnrichers: [{ getTags }] };
    const client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', options));
    vi.spyOn(client as unknown as { ensureConnected(): Promise<void> }, 'ensureConnected').mockResolvedValue(undefined);
    vi.spyOn(client['_connection'], 'eventStores', 'get').mockReturnValue({ ensureEventStore: async () => ({}) } as never);
    vi.spyOn(client['_connection'], 'eventTypes', 'get').mockReturnValue({ registerEventTypes: async () => ({}) } as never);
    const append = vi.fn().mockResolvedValue({ Response: { SequenceNumber: 0n, ConstraintViolations: [], Errors: [] } });
    const batch = vi.fn(async (request: { Events: { NamedTags?: unknown }[] }) => ({
        Response: { SequenceNumbers: request.Events.map((_, index) => BigInt(index)), ConstraintViolations: [], Errors: [] }
    }));
    vi.spyOn(client['_connection'], 'eventSequences', 'get').mockReturnValue({
        append, appendWithNamedTags: append, appendManyForEventSources: batch, appendManyForEventSourcesWithNamedTags: batch
    } as never);
    return { client, append, batch };
}

const pair = (Name: string, Value: string) => ({ Name, Value });
const named = (name: string, value: string) => new NamedTag(name, value);

describe('when enriching named tags on append', () => {
    it('sends call, ambient, property and custom tags in order, separately from static labels', async () => {
        const { client, append } = clientWithEnricher(({ eventSourceId, existingTags }) => [
            ...existingTags, named('trace', 'ambient'), named('audience', eventSourceId)
        ]);
        try {
            const { eventLog } = await client.getEventStore('deliveries');
            await EventTags.run('trace', 'ambient', () => EventTags.audience('not-for-the-log', () =>
                eventLog.append('custom', new DeliveryRequested(), { tags: ['shared', 'call'], namedTags: [named('trace', 'call')] })));
            expect(append.mock.calls[0][0]).toMatchObject({
                Tags: ['static', 'shared', 'call'],
                NamedTags: [pair('trace', 'call'), pair('trace', 'ambient'), pair('audience', 'property'), pair('audience', 'custom')]
            });
        } finally { client.dispose(); }
    });

    it('adds each batch event’s enrichment after its own and shared named tags', async () => {
        const { client, batch } = clientWithEnricher(({ eventSourceId }) => [named('batch', 'shared'), named('route', eventSourceId)]);
        try {
            const { eventLog } = await client.getEventStore('deliveries');
            await eventLog.appendMany([
                { eventSourceId: 'first', event: new DeliveryRequested(), namedTags: [named('batch', 'first')] },
                { eventSourceId: 'second', event: new DeliveryRequested() }
            ], { namedTags: [named('batch', 'shared')] });
            expect(batch.mock.calls[0][0].Events.map(event => event.NamedTags)).toEqual([
                [pair('batch', 'first'), pair('batch', 'shared'), pair('audience', 'property'), pair('route', 'first')],
                [pair('batch', 'shared'), pair('audience', 'property'), pair('route', 'second')]
            ]);
        } finally { client.dispose(); }
    });

    it('retains ambient tags from enrollment when committing outside the scope', async () => {
        const { client, batch } = clientWithEnricher(() => [named('dispatch', 'custom')]);
        try {
            const { unitOfWorkManager } = await client.getEventStore('deliveries');
            const unit = unitOfWorkManager.begin();
            EventTags.audience('enrolled', () => unit.addEvent(EventSequenceId.eventLog, 'source', new RecipientNotified()));
            await EventTags.audience('committed', () => unit.commit());
            expect(batch.mock.calls[0][0].Events[0].NamedTags).toEqual([
                pair('audience', 'enrolled'), pair('dispatch', 'custom'), pair('audience', 'committed')
            ]);
        } finally { client.dispose(); }
    });

    it('rejects a whole batch if an event requires an absent audience', async () => {
        const { client, batch } = clientWithEnricher(() => []);
        try {
            const { eventLog } = await client.getEventStore('deliveries');
            await expect(eventLog.appendMany('source', [new DeliveryRequested(), new RecipientNotified()]))
                .rejects.toMatchObject({ name: 'MissingAudience' });
            expect(batch).not.toHaveBeenCalled();
        } finally { client.dispose(); }
    });

    it('propagates an enricher failure before committing any group of a unit of work', async () => {
        const failure = new Error('enricher failed');
        const { client, batch } = clientWithEnricher(({ eventSourceId, existingTags }) => {
            if (eventSourceId === 'second' && existingTags.length > 0) throw failure;
            return [named('route', eventSourceId)];
        });
        try {
            const { unitOfWorkManager } = await client.getEventStore('deliveries');
            const unit = unitOfWorkManager.begin();
            unit.addEvent(EventSequenceId.eventLog, 'first', new DeliveryRequested());
            unit.addEvent(EventSequenceId.outbox, 'second', new DeliveryRequested());
            await expect(unit.commit()).rejects.toBe(failure);
            expect(batch).not.toHaveBeenCalled();
        } finally { client.dispose(); }
    });
});
