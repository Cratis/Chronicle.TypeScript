// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { a_delivery_kernel, aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { a_delivering_event_store, handled } from './given/a_delivering_event_store.js';

describe('when the connection is replaced after a reconnect', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should deliver the second session only through the new client', async () => {
        const { store, kernel: first, lifecycle } = a_delivering_event_store();
        const second = new a_delivery_kernel();
        first.claims.push(aClaim({ Id: 'before' }));
        await store.registerArtifacts();
        await vi.advanceTimersByTimeAsync(0);
        expect(first.operationsNamed('completeOccurrence')).toHaveLength(1);

        await lifecycle.disconnected(() => {});
        await vi.advanceTimersByTimeAsync(0);
        const callsOnTheClosedClient = first.calls.length;
        Reflect.set(first.connection, 'occurrences', second.connection.occurrences);
        second.claims.push(aClaim({ Id: 'after', Epoch: 9n }));
        await store.registerArtifacts();
        await vi.advanceTimersByTimeAsync(0);

        expect(handled.map(entry => entry.id)).toEqual(['before', 'after']);
        expect(second.operationsNamed('claimOccurrences').length).toBeGreaterThan(0);
        expect(second.operationsNamed('observeOccurrences')).toHaveLength(1);
        expect(second.operationsNamed('completeOccurrence')).toHaveLength(1);
        expect(first.calls).toHaveLength(callsOnTheClosedClient);
        store.disposeObservations();
    });
});
