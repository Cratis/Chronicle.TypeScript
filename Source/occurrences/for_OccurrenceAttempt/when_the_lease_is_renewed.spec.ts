// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { OccurrenceLeaseResult } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aBlockedHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

const unavailable = () => new ClientError('/Occurrences/RenewOccurrenceLease', Status.UNAVAILABLE, 'down');

describe('when the lease is renewed', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    function start(kernel: a_delivery_kernel) {
        const handler = aBlockedHandler();
        const session = new AbortController();
        const run = new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, handler.type).run(aClaim(), performance.now(), session.signal);
        return { handler, run, session, signal: () => handler.received[0].context.signal };
    }

    it('should renew every twenty seconds with the claim epoch and keep the handler running', async () => {
        const kernel = new a_delivery_kernel();
        const { handler, run, signal } = start(kernel);

        await vi.advanceTimersByTimeAsync(19_999);
        expect(kernel.operationsNamed('renewOccurrenceLease')).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(1);
        await vi.advanceTimersByTimeAsync(20_000);

        expect(kernel.operationsNamed('renewOccurrenceLease')).toEqual([
            { operation: 'renewOccurrenceLease', request: { EventStore: 'store', Namespace: 'tenant-a', ApplicationScope: false, Trigger: 'order-placed', OccurrenceId: 'occurrence-1', Epoch: 7n, LeaseSeconds: 60 } },
            { operation: 'renewOccurrenceLease', request: expect.objectContaining({ Epoch: 7n }) }
        ]);
        expect(signal().aborted).toBe(false);
        handler.release();
        await run;
        expect(kernel.operationsNamed('completeOccurrence')).toHaveLength(1);
    });

    it('should abort the handler and neither complete nor fail when the renewal is refused', async () => {
        const kernel = new a_delivery_kernel();
        kernel.renewals.push(OccurrenceLeaseResult.OccurrenceLeaseLost);
        const { handler, run, signal } = start(kernel);

        await vi.advanceTimersByTimeAsync(20_000);
        expect(signal().aborted).toBe(true);
        handler.release();
        await run;

        expect(kernel.calls.map(call => call.operation)).toEqual(['renewOccurrenceLease']);
    });

    it('should retry an unavailable renewal twice, one second apart, and keep the lease when it then succeeds', async () => {
        const kernel = new a_delivery_kernel();
        kernel.renewals.push(unavailable(), unavailable());
        const { handler, run, signal } = start(kernel);

        await vi.advanceTimersByTimeAsync(20_000);
        expect(kernel.operationsNamed('renewOccurrenceLease')).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(999);
        expect(kernel.operationsNamed('renewOccurrenceLease')).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(kernel.operationsNamed('renewOccurrenceLease')).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(1_000);
        expect(kernel.operationsNamed('renewOccurrenceLease')).toHaveLength(3);

        expect(signal().aborted).toBe(false);
        handler.release();
        await run;
        expect(kernel.operationsNamed('completeOccurrence')).toHaveLength(1);
    });

    it('should give up and abort after a third unavailable renewal', async () => {
        const kernel = new a_delivery_kernel();
        kernel.renewals.push(unavailable(), unavailable(), unavailable());
        const { handler, run, signal } = start(kernel);

        await vi.advanceTimersByTimeAsync(22_000);
        expect(kernel.operationsNamed('renewOccurrenceLease')).toHaveLength(3);
        expect(signal().aborted).toBe(true);
        handler.release();
        await run;
        expect(kernel.operationsNamed('completeOccurrence')).toEqual([]);
    });

    it('should abort five seconds before the lease expires without a confirmed renewal and skip settlement', async () => {
        const kernel = new a_delivery_kernel();
        kernel.renewals.push('hang');
        const { handler, run, signal } = start(kernel);

        await vi.advanceTimersByTimeAsync(54_999);
        expect(signal().aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(signal().aborted).toBe(true);
        handler.release();
        await run;

        expect(kernel.operationsNamed('completeOccurrence')).toEqual([]);
        expect(kernel.operationsNamed('failOccurrence')).toEqual([]);
    });
});
