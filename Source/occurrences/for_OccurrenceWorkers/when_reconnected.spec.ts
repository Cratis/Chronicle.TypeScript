// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionLifecycle } from '../../connection/ConnectionLifecycle.js';
import { OccurrenceWorkers } from '../OccurrenceWorkers.js';
import { a_delivery_kernel, aClaim } from './given/a_delivery_kernel.js';
import { OrderPlaced, aBlockedHandler, anEnvironment } from './given/deliveries.js';

describe('when the connection is lost and restored', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should stop the old session before the new one claims, with a new worker identity and one live worker', async () => {
        const kernel = new a_delivery_kernel();
        const lifecycle = new ConnectionLifecycle();
        const handler = aBlockedHandler();
        const workers = new OccurrenceWorkers(lifecycle, () => anEnvironment(kernel, lifecycle), 'tenant-a', () => [{ trigger: 'order-placed', triggerType: OrderPlaced, handler: handler.type }]);
        kernel.claims.push(aClaim());
        await workers.start();
        await vi.advanceTimersByTimeAsync(0);
        const oldIdentity = lifecycle.connectionId;
        expect(kernel.wakes.live).toBe(1);

        await lifecycle.disconnected(() => {});
        expect(handler.received[0].context.signal.aborted).toBe(true);
        expect(kernel.calls.filter(call => ['completeOccurrence', 'failOccurrence'].includes(call.operation))).toEqual([]);
        const claimsBefore = kernel.operationsNamed('claimOccurrences').length;

        kernel.claims.push(aClaim({ Id: 'occurrence-2', Epoch: 8n }));
        await workers.start();
        await vi.advanceTimersByTimeAsync(0);

        expect(kernel.wakes.live).toBe(1);
        expect(kernel.wakes.opened).toBe(2);
        const claims = kernel.operationsNamed('claimOccurrences').slice(claimsBefore).map(call => call.request as { WorkerId: string });
        expect(claims.length).toBeGreaterThan(0);
        expect(claims.every(claim => claim.WorkerId === lifecycle.connectionId && claim.WorkerId !== oldIdentity)).toBe(true);
        expect(handler.received.map(received => received.context.lease.epoch)).toEqual([7n, 8n]);
        workers.dispose();
    });

    it('should keep one worker per trigger when started again without a disconnect', async () => {
        const kernel = new a_delivery_kernel();
        const workers = new OccurrenceWorkers(new ConnectionLifecycle(), () => anEnvironment(kernel), 'tenant-a', () => [{ trigger: 'order-placed', triggerType: OrderPlaced, handler: aBlockedHandler().type }]);

        await workers.start();
        await vi.advanceTimersByTimeAsync(0);
        await workers.start();
        await vi.advanceTimersByTimeAsync(0);

        expect(kernel.wakes.live).toBe(1);
        workers.dispose();
    });
});
