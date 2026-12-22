// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { a_delivering_event_store, gate, handled } from './given/a_delivering_event_store.js';

describe('when the wall clock jumps while a handler runs', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it.each([[2 * 3_600_000], [-2 * 3_600_000]])('should keep the lease and renew it on schedule when the clock moves by %i ms', async jump => {
        const { store, kernel } = a_delivering_event_store();
        gate.block = true;
        kernel.claims.push(aClaim());
        await store.registerArtifacts();
        await vi.advanceTimersByTimeAsync(0);

        vi.setSystemTime(Date.now() + jump);
        await vi.advanceTimersByTimeAsync(21_000);

        expect(kernel.operationsNamed('renewOccurrenceLease')).toHaveLength(1);
        expect(handled[0].context.signal.aborted).toBe(false);
        gate.releases.splice(0).forEach(release => release());
        store.disposeObservations();
    });
});
