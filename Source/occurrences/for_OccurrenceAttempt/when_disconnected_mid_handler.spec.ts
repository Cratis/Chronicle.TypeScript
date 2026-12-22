// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aBlockedHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

describe('when disconnected in the middle of a handler', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it.each([[undefined], [new Error('late failure')]])('should abort the handler, end the attempt even if the handler ignores the signal, and not settle (%s)', async failure => {
        const kernel = new a_delivery_kernel();
        const handler = aBlockedHandler(failure);
        const session = new AbortController();
        const run = new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, handler.type).run(aClaim(), performance.now(), session.signal);
        await vi.advanceTimersByTimeAsync(0);

        session.abort();

        await run;
        expect(handler.received[0].context.signal.aborted).toBe(true);
        handler.release();
        await vi.advanceTimersByTimeAsync(0);
        expect(kernel.calls).toEqual([]);
    });
});
