// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, a_delivering_event_store, handled } from './given/a_delivering_event_store.js';

describe('when delivering to a registered handler', () => {
    it('should round-trip a trigger through recording and delivery as its declared type', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const { store, kernel } = a_delivering_event_store();
        try {
            await store.registerArtifacts();
            await vi.advanceTimersByTimeAsync(0);
            const trigger = new OrderPlaced();
            trigger.orderId = 'o-1';
            trigger.details.placedAt = new Date('2026-01-02T03:04:05.000Z');
            const recorded = await store.occurrences.record(trigger, 'order-placed-1');
            const { Payload, Trigger } = kernel.operationsNamed('recordOccurrence')[0].request as { Payload: string; Trigger: string };
            kernel.claims.push(aClaim({ Id: recorded.id, Payload, Trigger }));
            kernel.wakes.wake();
            await vi.advanceTimersByTimeAsync(0);

            expect(kernel.calls[0].operation).toBe('registerTriggers');
            expect(kernel.operationsNamed('failOccurrence')).toEqual([]);
            expect(handled.map(({ description, id }) => ({ description, id })))
                .toEqual([{ description: 'o-1 at 2026-01-02T03:04:05.000Z', id: 'occurrence-1' }]);
            expect(kernel.operationsNamed('completeOccurrence')).toHaveLength(1);
            expect(kernel.wakes.live).toBe(1);

            store.disposeObservations();
            await vi.advanceTimersByTimeAsync(0);
            expect(kernel.wakes.live).toBe(0);
        } finally {
            store.disposeObservations();
            vi.useRealTimers();
        }
    });
});
