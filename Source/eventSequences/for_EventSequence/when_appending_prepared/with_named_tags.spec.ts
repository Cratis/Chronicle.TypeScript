// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { chai, describe, it, vi } from 'vitest';
import { EventSequence, EventSequenceId } from '../../index.js';
import { audience, eventType, EventTags, NamedTag, type EventTagEnricher } from '../../../events/index.js';
import { createEventTagResolver } from '../../../events/resolveEventTags.js';
import type { ChronicleConnection } from '../../../connection/index.js';
import type { IUnitOfWorkManager } from '../../../transactions/index.js';

@eventType('invoice-paid')
class InvoicePaid {
    @field(Number) amount: number;
    constructor(amount: number) {
        if (!(amount > 0)) throw new RangeError('Payment amount must be positive');
        this.amount = amount;
    }
}

@eventType('invoice-sent')
class InvoiceSent {
    @field(String) @audience() recipient: string;
    constructor(recipient = '') { this.recipient = recipient; }
}

function a_sequence_with(enricher: EventTagEnricher['getTags']) {
    const single = { Response: { SequenceNumber: 7n, ConstraintViolations: [], Errors: [] } };
    const append = vi.fn().mockResolvedValue(single);
    const appendWithNamedTags = vi.fn().mockResolvedValue(single);
    const connection = { eventSequences: { append, appendWithNamedTags } } as unknown as ChronicleConnection;
    const sequence = new EventSequence(EventSequenceId.eventLog, 'store', 'tenant', connection, {} as IUnitOfWorkManager,
        undefined, undefined, undefined, [], undefined, createEventTagResolver('store', [{ getTags: enricher }]));
    return { sequence, appendWithNamedTags };
}

const tags = (request: { NamedTags: { Name: string; Value: string }[] }) => request.NamedTags.map(({ Name, Value }) => `${Name}=${Value}`);

describe('when appending a prepared event with named tags', () => {
    it('should resolve ambient and enricher tags at append without rehydrating the event', async () => {
        const { sequence, appendWithNamedTags } = a_sequence_with(({ eventSourceId }) => [new NamedTag('invoice', eventSourceId)]);
        const prepared = await sequence.prepare(new InvoicePaid(42));

        const result = await EventTags.run('trace', 'ambient', () => sequence.appendPrepared('invoice-1', prepared));

        chai.assert.equal(result.sequenceNumber.value, 7n);
        chai.assert.deepEqual(tags(appendWithNamedTags.mock.calls[0][0]), ['trace=ambient', 'invoice=invoice-1']);
    });

    it('should resolve audience properties and enrichers from the captured snapshot', async () => {
        const { sequence, appendWithNamedTags } = a_sequence_with(({ event }) => [new NamedTag('seen', (event as InvoiceSent).recipient)]);
        const event = new InvoiceSent('original');
        const prepared = await sequence.prepare(event);
        event.recipient = 'edited';

        await sequence.appendPrepared('invoice-1', prepared);

        chai.assert.deepEqual(tags(appendWithNamedTags.mock.calls[0][0]), ['audience=original', 'seen=original']);
    });
});
