// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { chai, describe, it, vi } from 'vitest';
import { eventType } from '../../../events/index.js';
import { ConcurrencyScopeBuilder } from '../../index.js';
import { a_prepared_sequence } from '../given_a_prepared_sequence.fixture.js';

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
    @field(String) number: string;
    constructor(number = '') { this.number = number; }
}

describe('when appending a prepared event', () => {
    it.each([
        { policy: 'default strategy', withScope: false, withStrategy: false },
        { policy: 'explicit scope', withScope: true, withStrategy: true },
        { policy: 'strategy that ignores the payload', withScope: false, withStrategy: true }
    ])('should send captured content without rehydration with $policy', async ({ withScope, withStrategy }) => {
        const strategy = withStrategy ? vi.fn() : undefined;
        const { sequence, append } = a_prepared_sequence([], undefined, strategy);
        const options = withScope ? { concurrencyScope: new ConcurrencyScopeBuilder().expectingNoMatchingEvent().build() } : undefined;
        const prepared = await sequence.prepare(new InvoicePaid(42));

        const result = await sequence.appendPrepared('invoice-1', prepared, options);

        chai.assert.equal(result.sequenceNumber.value, 7n);
        chai.assert.deepEqual(JSON.parse(append.mock.calls[0][0].Content), { amount: 42 });
        if (strategy) chai.assert.lengthOf(strategy.mock.calls, withScope ? 0 : 1);
    });

    it('should not send an append if an active subscriber needs an instance that cannot be rehydrated', async () => {
        const { sequence, append } = a_prepared_sequence();
        const prepared = await sequence.prepare(new InvoicePaid(42));
        const notifications = sequence.appendOperations[Symbol.asyncIterator]();
        try {
            const failure = await sequence.appendPrepared('invoice-1', prepared).catch((error: unknown) => error);

            chai.assert.instanceOf(failure, RangeError);
            chai.assert.isEmpty(append.mock.calls);
        } finally {
            await notifications.return?.();
        }
    });

    it('should return the committed result even if a subscriber joining during the append cannot receive the instance', async () => {
        const { sequence, append } = a_prepared_sequence();
        const prepared = await sequence.prepare(new InvoicePaid(42));
        let notifications: ReturnType<typeof sequence.appendOperations[typeof Symbol.asyncIterator]> | undefined;
        append.mockImplementationOnce(async () => {
            notifications = sequence.appendOperations[Symbol.asyncIterator]();
            return { Response: { SequenceNumber: 7n, ConstraintViolations: [], Errors: [] } };
        });
        try {
            const result = await sequence.appendPrepared('invoice-1', prepared);

            chai.assert.equal(result.sequenceNumber.value, 7n);
        } finally {
            await notifications?.return?.();
        }
    });

    it.each([false, true])('should notify subscribers with a rehydrated snapshot (custom strategy: %s)', async withStrategy => {
        const strategy = withStrategy ? vi.fn() : undefined;
        const { sequence } = a_prepared_sequence([], undefined, strategy);
        const event = new InvoiceSent('original');
        const prepared = await sequence.prepare(event);
        const notifications = sequence.appendOperations[Symbol.asyncIterator]();
        try {
            event.number = 'edited';
            await sequence.appendPrepared('invoice-1', prepared);
            const { value } = await notifications.next();
            const content = value?.[0].event.content;

            chai.assert.instanceOf(content, InvoiceSent);
            chai.assert.deepEqual(content, { number: 'original' });
            if (strategy) chai.assert.strictEqual(strategy.mock.calls[0]?.[0].events[0].event, content);
        } finally {
            await notifications.return?.();
        }
    });
});
