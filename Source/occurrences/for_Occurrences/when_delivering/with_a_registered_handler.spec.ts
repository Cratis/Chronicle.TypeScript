// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { a_delivering_event_store, handled } from './given/a_delivering_event_store.js';

describe('when delivering to a registered handler', () => {
    it('should register the trigger, deliver the claimed occurrence and complete it, and stop when disposed', async () => {
        const { store, kernel } = a_delivering_event_store();
        kernel.claims.push(aClaim());

        await store.registerArtifacts();
        await vi.waitFor(() => expect(kernel.operationsNamed('completeOccurrence')).toHaveLength(1));

        expect(kernel.calls[0].operation).toBe('registerTriggers');
        expect(handled.map(({ trigger, id }) => ({ trigger, id }))).toEqual([{ trigger: { orderId: 'o-1' }, id: 'occurrence-1' }]);
        expect(kernel.wakes.live).toBe(1);

        store.disposeObservations();
        await vi.waitFor(() => expect(kernel.wakes.live).toBe(0));
    });
});
