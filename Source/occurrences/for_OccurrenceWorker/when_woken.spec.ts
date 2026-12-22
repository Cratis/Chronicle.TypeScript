// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { OccurrenceWorker } from '../OccurrenceWorker.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aBlockedHandler, aHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

describe('when a worker is woken', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should claim one at a time until the kernel has no more, and again on the next wake', async () => {
        const kernel = new a_delivery_kernel();
        const environment = anEnvironment(kernel);
        const handler = aHandler();
        kernel.claims.push(aClaim({ Id: 'occurrence-1' }), aClaim({ Id: 'occurrence-2' }));
        const stop = new AbortController();
        const run = new OccurrenceWorker(environment, 'order-placed', scope, new OccurrenceAttempt(environment, scope, OrderPlaced, handler.type)).run(stop.signal);
        await vi.advanceTimersByTimeAsync(0);

        expect(handler.received.map(received => received.context.id)).toEqual(['occurrence-1', 'occurrence-2']);
        expect(kernel.operationsNamed('claimOccurrences')).toHaveLength(3);

        kernel.claims.push(aClaim({ Id: 'occurrence-3' }));
        kernel.wakes.wake();
        await vi.advanceTimersByTimeAsync(0);

        expect(handler.received.map(received => received.context.id)).toEqual(['occurrence-1', 'occurrence-2', 'occurrence-3']);
        expect(kernel.operationsNamed('claimOccurrences')).toHaveLength(5);
        stop.abort();
        await run;
    });

    it('should coalesce the wakes that arrive while a handler runs into one more claim round', async () => {
        const kernel = new a_delivery_kernel();
        const environment = anEnvironment(kernel);
        const handler = aBlockedHandler();
        kernel.claims.push(aClaim());
        const stop = new AbortController();
        const run = new OccurrenceWorker(environment, 'order-placed', scope, new OccurrenceAttempt(environment, scope, OrderPlaced, handler.type)).run(stop.signal);
        await vi.advanceTimersByTimeAsync(0);

        kernel.wakes.wake();
        kernel.wakes.wake();
        kernel.wakes.wake();
        await vi.advanceTimersByTimeAsync(0);
        expect(kernel.operationsNamed('claimOccurrences')).toHaveLength(1);
        handler.release();
        await vi.advanceTimersByTimeAsync(0);

        expect(kernel.operationsNamed('claimOccurrences')).toHaveLength(3);
        stop.abort();
        await run;
    });
});
