// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { a_delivering_event_store, handled } from './given/a_delivering_event_store.js';

describe('while registering artifacts', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it.each([{ outcome: 'succeeds', succeeds: true }, { outcome: 'fails', succeeds: false }])(
        'should only deliver queued occurrences if registration $outcome', async ({ succeeds }) => {
            const { store, kernel } = a_delivering_event_store();
            const seedingStarted = Promise.withResolvers<void>();
            const seedData = Promise.withResolvers<void>();
            const error = new Error('Seed registration failed');
            vi.spyOn(store.seeding, 'register').mockImplementation(() => {
                seedingStarted.resolve();
                return seedData.promise;
            });
            kernel.claims.push(aClaim());
            const registration = store.registerArtifacts();
            try {
                await seedingStarted.promise;
                await vi.advanceTimersByTimeAsync(0);
                expect(kernel.operationsNamed('registerTriggers')).toHaveLength(1);
                expect(kernel.wakes.live).toBe(0);
                expect(kernel.operationsNamed('claimOccurrences')).toHaveLength(0);
                expect(handled).toHaveLength(0);

                if (succeeds) {
                    seedData.resolve();
                    await registration;
                } else {
                    seedData.reject(error);
                    await expect(registration).rejects.toBe(error);
                }
                await vi.advanceTimersByTimeAsync(0);

                expect(handled).toHaveLength(succeeds ? 1 : 0);
                expect(kernel.operationsNamed('completeOccurrence')).toHaveLength(succeeds ? 1 : 0);
                if (!succeeds) expect(kernel.operationsNamed('claimOccurrences')).toHaveLength(0);
            } finally {
                store.disposeObservations();
                seedData.resolve();
                await Promise.allSettled([registration]);
            }
        });
});
