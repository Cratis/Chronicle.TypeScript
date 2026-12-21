// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { OccurrenceWorkers } from '../OccurrenceWorkers.js';
import { a_delivery_kernel } from './given/a_delivery_kernel.js';
import { OrderPlaced, aHandler, anEnvironment } from './given/deliveries.js';

describe('when the workers watch for connection failure', () => {
    function lifecycle() {
        const unsubscribeDisconnected = vi.fn();
        const unsubscribeFailed = vi.fn();
        return {
            unsubscribeDisconnected,
            unsubscribeFailed,
            failure: undefined,
            onOwnerDisconnected: vi.fn(() => unsubscribeDisconnected),
            onOwnerFailed: vi.fn(() => unsubscribeFailed)
        };
    }

    it('should subscribe through the owner-weak subscription, with the workers as the owner, and not through a strong one', () => {
        const fake = lifecycle();

        const workers = new OccurrenceWorkers(fake, () => anEnvironment(new a_delivery_kernel()), 'tenant-a', () => [{ trigger: 'order-placed', triggerType: OrderPlaced, handler: aHandler().type }]);

        expect(fake.onOwnerFailed).toHaveBeenCalledWith(workers, expect.any(Function));
        expect(fake).not.toHaveProperty('onFailed');
    });

    it('should remove both subscriptions when disposed', () => {
        const fake = lifecycle();
        const workers = new OccurrenceWorkers(fake, () => anEnvironment(new a_delivery_kernel()), 'tenant-a', () => []);

        workers.dispose();

        expect(fake.unsubscribeDisconnected).toHaveBeenCalledOnce();
        expect(fake.unsubscribeFailed).toHaveBeenCalledOnce();
    });
});
