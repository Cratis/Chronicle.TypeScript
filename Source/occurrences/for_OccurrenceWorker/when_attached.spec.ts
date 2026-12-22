// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionLifecycle } from '../../connection/ConnectionLifecycle.js';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { OccurrenceWorker } from '../OccurrenceWorker.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

describe('when a worker is attached', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should observe for wakes and claim once on attach without waiting for a wake', async () => {
        const kernel = new a_delivery_kernel();
        const lifecycle = new ConnectionLifecycle();
        const environment = anEnvironment(kernel, lifecycle);
        const handler = aHandler();
        kernel.claims.push(aClaim());
        const stop = new AbortController();

        const run = new OccurrenceWorker(environment, 'order-placed', scope, new OccurrenceAttempt(environment, scope, OrderPlaced, handler.type)).run(stop.signal);
        await vi.advanceTimersByTimeAsync(0);

        expect(kernel.operationsNamed('observeOccurrences')).toEqual([{
            operation: 'observeOccurrences',
            request: { EventStore: 'store', Namespace: 'tenant-a', Trigger: 'order-placed', ApplicationScope: false, WakeOnly: true, Limit: 0 }
        }]);
        expect(kernel.operationsNamed('claimOccurrences')[0]).toEqual({
            operation: 'claimOccurrences',
            request: { EventStore: 'store', Namespace: 'tenant-a', Trigger: 'order-placed', ApplicationScope: false, WorkerId: lifecycle.connectionId, LeaseSeconds: 60, Max: 1 }
        });
        expect(handler.received).toHaveLength(1);

        stop.abort();
        await run;
        expect(kernel.wakes.live).toBe(0);
    });
});
