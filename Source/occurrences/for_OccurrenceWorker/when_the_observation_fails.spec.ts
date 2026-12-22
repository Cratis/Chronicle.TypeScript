// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { OccurrenceWorker } from '../OccurrenceWorker.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

describe('when the observation fails', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should wait one second and observe again until stopped', async () => {
        const kernel = new a_delivery_kernel();
        const environment = anEnvironment(kernel);
        const stop = new AbortController();
        const run = new OccurrenceWorker(environment, 'order-placed', scope, new OccurrenceAttempt(environment, scope, OrderPlaced, aHandler().type)).run(stop.signal);
        await vi.advanceTimersByTimeAsync(0);
        expect(kernel.wakes.opened).toBe(1);

        kernel.wakes.fail(new Error('stream broke'));
        await vi.advanceTimersByTimeAsync(999);
        expect(kernel.wakes.opened).toBe(1);
        expect(kernel.wakes.live).toBe(0);
        await vi.advanceTimersByTimeAsync(1);
        expect(kernel.wakes.opened).toBe(2);

        stop.abort();
        await run;
        expect(kernel.wakes.live).toBe(0);
    });

    it('should neither observe nor claim when the kernel does not advertise occurrences, and retry later', async () => {
        const kernel = new a_delivery_kernel();
        kernel.capabilities = [];
        const environment = anEnvironment(kernel);
        const handler = aHandler();
        kernel.claims.push(aClaim());
        const stop = new AbortController();
        const run = new OccurrenceWorker(environment, 'order-placed', scope, new OccurrenceAttempt(environment, scope, OrderPlaced, handler.type)).run(stop.signal);
        await vi.advanceTimersByTimeAsync(2_500);

        expect(kernel.calls).toEqual([]);

        kernel.capabilities = ['occurrences'];
        await vi.advanceTimersByTimeAsync(1_000);

        expect(handler.received.map(received => received.context.id)).toEqual(['occurrence-1']);
        stop.abort();
        await run;
    });
});
