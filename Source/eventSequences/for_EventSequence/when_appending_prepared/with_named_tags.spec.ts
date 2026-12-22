// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { chai, describe, it, vi } from 'vitest';
import { EventSequence, EventSequenceId } from '../../index.js';
import { audience, eventType, EventTags, NamedTag, type EventTagContext, type EventTagEnricher } from '../../../events/index.js';
import { createEventTagResolver, type ResolveEventTags } from '../../../events/resolveEventTags.js';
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

@eventType('reminder-sent')
class ReminderSent {
    @audience() recipient: string;
    constructor(recipient = 'default') { this.recipient = recipient; }
}

@eventType('frozen-reminder-sent')
class FrozenReminderSent {
    @audience() recipient: string;
    constructor(recipient = 'default') {
        this.recipient = recipient;
        Object.freeze(this);
    }
}

@eventType('payment-scheduled')
class PaymentScheduled {
    @field(String) reference: string;
    due: Date;
    constructor(reference = '', due = new Date(Date.UTC(2000, 0, 1))) {
        this.reference = reference;
        this.due = due;
    }
    get dueYear() { return this.due.getUTCFullYear(); }
}

@eventType('refund-issued')
class RefundIssued {
    static constructed = 0;
    @field(Number) amount: number;
    constructor(amount?: number) {
        RefundIssued.constructed++;
        if (amount === undefined) throw new RangeError('A refund needs an amount');
        this.amount = amount;
    }
}

function a_sequence_with(enricher: EventTagEnricher['getTags'], ...more: EventTagEnricher['getTags'][]) {
    return a_sequence_resolving_with(createEventTagResolver('store', [enricher, ...more].map(getTags => ({ getTags }))));
}

function a_sequence_resolving_with(resolveEventTags: ResolveEventTags) {
    const single = { Response: { SequenceNumber: 7n, ConstraintViolations: [], Errors: [] } };
    const append = vi.fn().mockResolvedValue(single);
    const appendWithNamedTags = vi.fn().mockResolvedValue(single);
    const connection = { eventSequences: { append, appendWithNamedTags } } as unknown as ChronicleConnection;
    const sequence = new EventSequence(EventSequenceId.eventLog, 'store', 'tenant', connection, {} as IUnitOfWorkManager,
        undefined, undefined, undefined, [], undefined, resolveEventTags);
    return { sequence, append, appendWithNamedTags };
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

    it('should send the same audience as an ordinary append for an audience property without a field declaration', async () => {
        const { sequence, appendWithNamedTags } = a_sequence_with(() => []);

        await sequence.append('reminder-1', new ReminderSent('actual'));
        await sequence.appendPrepared('reminder-1', await sequence.prepare(new ReminderSent('actual')));

        const [ordinary, prepared] = appendWithNamedTags.mock.calls.map(([request]) => request);
        chai.assert.deepEqual(tags(prepared), tags(ordinary));
        chai.assert.deepEqual(tags(prepared), ['audience=actual']);
    });

    it('should give a custom resolver the rehydrated event', async () => {
        const resolve = vi.fn<ResolveEventTags>(() => []);
        const { sequence } = a_sequence_resolving_with(resolve);
        const prepared = await sequence.prepare(new InvoiceSent('original'));

        await sequence.appendPrepared('invoice-1', prepared);

        const event = resolve.mock.calls[0][2];
        chai.assert.instanceOf(event, InvoiceSent);
        chai.assert.deepEqual(event, { recipient: 'original' });
    });

    it('should not append if enrichers caught a failure to rehydrate the event', async () => {
        const swallow = (context: EventTagContext) => { try { return [new NamedTag('seen', String(context.event))]; } catch { return []; } };
        const { sequence, append, appendWithNamedTags } = a_sequence_with(swallow, swallow);
        const prepared = await sequence.prepare(new RefundIssued(5));
        RefundIssued.constructed = 0;

        const failure = await sequence.appendPrepared('refund-1', prepared).catch((error: unknown) => error);

        chai.assert.instanceOf(failure, RangeError);
        chai.assert.equal(RefundIssued.constructed, 1);
        chai.assert.isEmpty(append.mock.calls);
        chai.assert.isEmpty(appendWithNamedTags.mock.calls);
    });

    it('should send the captured audience of a frozen event', async () => {
        const { sequence, appendWithNamedTags } = a_sequence_with(() => []);

        await sequence.appendPrepared('reminder-1', await sequence.prepare(new FrozenReminderSent('actual')));

        chai.assert.deepEqual(tags(appendWithNamedTags.mock.calls[0][0]), ['audience=actual']);
    });

    it('should give enrichers a typed rehydrated event', async () => {
        const { sequence, appendWithNamedTags } = a_sequence_with(({ event }) => [new NamedTag('year', String((event as PaymentScheduled).dueYear))]);
        const prepared = await sequence.prepare(new PaymentScheduled('payment-1', new Date(Date.UTC(2030, 5, 1))));

        await sequence.appendPrepared('payment-1', prepared);

        chai.assert.match(tags(appendWithNamedTags.mock.calls[0][0])[0], /^year=\d{4}$/);
    });
});
