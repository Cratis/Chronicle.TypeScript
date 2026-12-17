// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AppendOutcome as WireOutcome, IdempotencyConflictReason as WireReason } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../connection/index.js';
import { NamedTag } from '../events/NamedTag.js';
import { eventType } from '../events/eventTypeDecorator.js';
import { tag } from '../events/tagDecorator.js';
import type { IUnitOfWorkManager } from '../transactions/IUnitOfWorkManager.js';
import type { AppendOptions } from './AppendOptions.js';
import type { EventEnrichmentProvider } from './EventEnrichmentProvider.js';
import { EventSequence } from './EventSequence.js';
import { EventSequenceId } from './EventSequenceId.js';
import { IdempotentAppendsNotSupported } from './IdempotentAppendsNotSupported.js';

@eventType('recorded-once')
class Recorded {
    constructor(readonly value: string) {}
}

@eventType('confirmed-once')
@tag('confirmed')
class Confirmed {
    constructor(readonly value: string) {}
}

const key = 'order-1';
const firstKey = 'C34ED6CF1376D2BF3C3C9CE39004C7A569EC9AAF2246EE08FF08647AEEB907C8';
const secondKey = '75577FF495A2341DAFDFC2C2E3D82E4E488A262047CA84DED53DBABF64C6B70E';
const singleResponse = { SequenceNumber: 11n, Outcome: WireOutcome.Committed };
const batchResponse = { SequenceNumbers: [11n, 12n], Outcomes: [WireOutcome.Committed, WireOutcome.Committed] };
const source = 'source';

function createEventSequenceClient() {
    return {
        appendOnce: vi.fn().mockResolvedValue({ Response: singleResponse }),
        appendOnceWithNamedTags: vi.fn().mockResolvedValue({ Response: singleResponse }),
        appendManyOnce: vi.fn().mockResolvedValue({ Response: batchResponse }),
        appendManyOnceWithNamedTags: vi.fn().mockResolvedValue({ Response: batchResponse }),
        append: vi.fn(), appendWithNamedTags: vi.fn(), appendManyForEventSources: vi.fn(), appendManyForEventSourcesWithNamedTags: vi.fn()
    };
}

function setup(capabilities: string[] = ['idempotent-appends'], providers: readonly EventEnrichmentProvider[] = []) {
    const eventSequences = createEventSequenceClient();
    let selected = eventSequences;
    const connection = {
        transportGeneration: 1,
        get eventSequences() { return selected; },
        hasKernelCapability: vi.fn(async (capability: string) => capabilities.includes(capability))
    };
    function replaceTransport() {
        connection.transportGeneration++;
        selected = createEventSequenceClient();
        return selected;
    }
    const sequence = new EventSequence(new EventSequenceId('outbox'), 'store', 'tenant',
        connection as unknown as ChronicleConnection, {} as IUnitOfWorkManager, undefined, undefined, undefined, providers);
    return { sequence, eventSequences, connection, replaceTransport };
}

const methods = [
    { method: 'appendOnce', invoke: async (sequence: EventSequence, id = key, options?: AppendOptions, event: object = new Recorded('first')) =>
        [await sequence.appendOnce(source, event, id, options)] },
    { method: 'appendManyOnce', invoke: async (sequence: EventSequence, id = key, options?: AppendOptions, event: object = new Confirmed('second')) =>
        sequence.appendManyOnce(source, [new Recorded('first'), event], id, options) }
] as const;

for (const { method, invoke } of methods) {
    describe(method, () => {
        it.each([false, true])('should carry the keys, route and tags to the keyed RPC (named tags: %s)', async withNamedTags => {
            const { sequence, eventSequences } = setup();
            const options = { tags: ['import'], namedTags: withNamedTags ? [new NamedTag('kind', 'order')] : [],
                sourceType: 'sales', streamType: 'orders', streamId: '2026', subject: 'subject',
                concurrencyScope: { sequenceNumber: 10n } };
            const results = await invoke(sequence, key, options);

            const transport = withNamedTags ? `${method}WithNamedTags` as const : method;
            const { mock } = eventSequences[transport];
            expect(mock.calls).toHaveLength(1);
            const request = mock.calls[0][0];
            expect(request).toMatchObject({ EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'outbox' });
            const events = method === 'appendOnce' ? [{ Event: request, IdempotencyKey: request.IdempotencyKey }] : request.Events;
            expect(events.map((entry: { IdempotencyKey: string }) => entry.IdempotencyKey)).toEqual(method === 'appendOnce' ? [key] : [firstKey, secondKey]);
            expect(events[0].Event).toMatchObject({
                EventSourceId: source, EventSourceType: 'sales', EventStreamType: 'orders', EventStreamId: '2026', Subject: 'subject',
                EventType: { Id: 'recorded-once', Generation: 1 }, Tags: ['import'],
                ...(withNamedTags ? { NamedTags: [{ Name: 'kind', Value: 'order' }] } : {})
            });
            expect(JSON.parse(events[0].Event.Content)).toEqual({ value: 'first' });
            if (method === 'appendManyOnce') expect(events[1].Event.Tags).toEqual(['confirmed', 'import']);
            expect(method === 'appendOnce' ? request.ConcurrencyScope : request.ConcurrencyScopes[0].Scope).toMatchObject({ SequenceNumber: 10n });
            expect(results.map(({ sequenceNumber, outcome, isSuccess }) => [sequenceNumber.value, outcome, isSuccess])).toEqual(
                (method === 'appendOnce' ? [11n] : [11n, 12n]).map(number => [number, 'appended', true]));
        });

        it('should refuse before sending any append if the connected kernel does not advertise idempotent appends', async () => {
            const { sequence, eventSequences } = setup(['scheduled-appends']);
            await expect(invoke(sequence)).rejects.toHaveProperty('name', 'IdempotentAppendsNotSupported');
            for (const rpc of Object.values(eventSequences)) expect(rpc).not.toHaveBeenCalled();
        });

        it.each(['a successful capability check', 'a failed capability check', 'enrichment', 'client selection'] as const)(
            'should refuse without sending when the transport changes during %s', async stage => {
                const enrich = vi.fn<EventEnrichmentProvider>();
                const { sequence, eventSequences, connection, replaceTransport } = setup(undefined, [enrich]);
                switch (stage) {
                    case 'a successful capability check':
                    case 'a failed capability check':
                        connection.hasKernelCapability.mockImplementationOnce(async () => {
                            await Promise.resolve();
                            replaceTransport();
                            if (stage === 'a failed capability check') throw new Error('Capability check interrupted');
                            return true;
                        });
                        break;
                    case 'enrichment':
                        enrich.mockImplementationOnce(async () => {
                            await Promise.resolve();
                            replaceTransport();
                        });
                        break;
                    case 'client selection':
                        vi.spyOn(connection, 'eventSequences', 'get').mockImplementationOnce(replaceTransport);
                        break;
                }

                await expect(invoke(sequence)).rejects.toBeInstanceOf(IdempotentAppendsNotSupported);
                if (stage.endsWith('capability check')) expect(enrich).not.toHaveBeenCalled();
                for (const client of [eventSequences, connection.eventSequences]) {
                    for (const rpc of Object.values(client)) expect(rpc).not.toHaveBeenCalled();
                }
            }
        );

        it('should reject an undecorated event without sending an append', async () => {
            const { sequence, eventSequences } = setup();
            await expect(invoke(sequence, key, undefined, {})).rejects.toBeInstanceOf(TypeError);
            for (const rpc of Object.values(eventSequences)) expect(rpc).not.toHaveBeenCalled();
        });

        it('should refuse rather than fall back when a kernel advertising the capability lacks the RPC', async () => {
            const { sequence, eventSequences } = setup();
            eventSequences[method].mockRejectedValue(new ClientError('/event-sequences', Status.UNIMPLEMENTED, 'RPC unavailable'));
            await expect(invoke(sequence)).rejects.toHaveProperty('name', 'IdempotentAppendsNotSupported');
            expect(eventSequences.append).not.toHaveBeenCalled();
            expect(eventSequences.appendManyForEventSources).not.toHaveBeenCalled();
        });

        it('should report a conflict, including on a rejected batch with no sequence numbers', async () => {
            const { sequence, eventSequences } = setup();
            const refusedKey = method === 'appendOnce' ? key : secondKey;
            eventSequences[method].mockResolvedValue({ Response: {
                SequenceNumber: 18446744073709551615n, SequenceNumbers: [], Outcome: WireOutcome.Committed, Outcomes: [],
                IdempotencyConflicts: [{ Key: refusedKey, ExistingSequenceNumber: 12n, StoredEventTypeId: 'recorded-once',
                    StoredEventTypeGeneration: 1, RequestedGeneration: 2, Reason: WireReason.Generation }]
            } });

            const results = await invoke(sequence);

            expect(results).toHaveLength(method === 'appendOnce' ? 1 : 2);
            for (const result of results) {
                expect(result.isSuccess).toBe(false);
                expect(result.hasIdempotencyConflicts).toBe(true);
                await expect(result.waitForCompletion()).resolves.toMatchObject({ failedPartitions: [] });
                expect(result.idempotencyConflicts).toMatchObject([{
                    key: refusedKey, existingSequenceNumber: { value: 12n }, storedEventType: { id: { value: 'recorded-once' }, generation: { value: 1 } },
                    requestedGeneration: { value: 2 }, reason: 'generation'
                }]);
            }
        });
    });
}

describe('when retrying an append', () => {
    it('should return original sequence numbers and notify only for a newly appended event', async () => {
        const { sequence, eventSequences } = setup();
        eventSequences.appendOnce.mockResolvedValue({ Response: { SequenceNumber: 9n, Outcome: WireOutcome.AlreadyAppendedAfterErasure } });
        eventSequences.appendManyOnce.mockResolvedValue({ Response: { SequenceNumbers: [10n, 11n], Outcomes: [WireOutcome.AlreadyAppended, WireOutcome.Committed] } });
        const notifications = sequence.appendOperations[Symbol.asyncIterator]();
        try {
            const single = await methods[0].invoke(sequence);
            const batch = await methods[1].invoke(sequence);
            expect([...single, ...batch].map(({ outcome, sequenceNumber, isSuccess }) => [outcome, sequenceNumber.value, isSuccess]))
                .toEqual([['alreadyAppendedAfterErasure', 9n, true], ['alreadyAppended', 10n, true], ['appended', 11n, true]]);
            const notice = await notifications.next();
            expect(notice.value?.map(({ result }) => result.sequenceNumber.value)).toEqual([11n]);
        } finally {
            await notifications.return?.();
        }
    });

    it.each(['', 'x'.repeat(513)])('should not send keys outside the accepted length (%#. case)', async invalid => {
        const { sequence, eventSequences } = setup();
        await expect(methods[0].invoke(sequence, invalid)).rejects.toBeInstanceOf(RangeError);
        expect(eventSequences.appendOnce).not.toHaveBeenCalled();
    });
});
