// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionLifecycle } from '../../connection/ConnectionLifecycle.js';
import { OccurrenceWorkers } from '../OccurrenceWorkers.js';
import { a_delivery_kernel } from './given/a_delivery_kernel.js';
import { OrderPlaced, aHandler, anEnvironment } from './given/deliveries.js';

describe('when the workers are disposed', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should stop observing and never start again, even after a reconnect', async () => {
        const kernel = new a_delivery_kernel();
        const lifecycle = new ConnectionLifecycle();
        const workers = new OccurrenceWorkers(lifecycle, () => anEnvironment(kernel, lifecycle), 'tenant-a', () => [{ trigger: 'order-placed', triggerType: OrderPlaced, handler: aHandler().type }]);
        await workers.start();
        await vi.advanceTimersByTimeAsync(0);
        expect(kernel.wakes.live).toBe(1);

        workers.dispose();
        await vi.advanceTimersByTimeAsync(0);
        expect(kernel.wakes.live).toBe(0);

        const calls = kernel.calls.length;
        await workers.start();
        await lifecycle.disconnected(() => {});
        await vi.advanceTimersByTimeAsync(5_000);
        expect(kernel.calls).toHaveLength(calls);
    });
});
