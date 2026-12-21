// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { OccurrencesNotSupported, trigger, TriggerNotValid } from '../index.js';
import { an_event_store } from '../for_TriggerRegistry/given/an_event_store.js';
import { a_kernel_occurrences_service } from './given/a_kernel_occurrences_service.js';

@trigger('order-placed')
class OrderPlaced {}

class OrderCancelled {}

describe('when retrying a quarantined occurrence', () => {
    it.each([['order-placed', false], [OrderPlaced, true]] as const)('should return the kernel decision for %s in the current namespace', async (trigger, retried) => {
        const { store, kernel } = an_event_store();
        kernel.retried = retried;
        await store.registerArtifacts();

        expect(await store.occurrences.retryQuarantined!(trigger, 'occurrence-1')).toBe(retried);
        expect(kernel.calls.filter(call => call.operation === 'retryQuarantinedOccurrence')).toEqual([{
            operation: 'retryQuarantinedOccurrence',
            request: { EventStore: 'store', Namespace: 'tenant-a', Trigger: 'order-placed', OccurrenceId: 'occurrence-1', ApplicationScope: false }
        }]);
    });

    it.each(['\u0085 ', OrderCancelled] as const)('should refuse an invalid trigger without sending the retry', async trigger => {
        const kernel = new a_kernel_occurrences_service();
        await expect(kernel.occurrences.retryQuarantined(trigger, 'occurrence-1')).rejects.toBeInstanceOf(TriggerNotValid);
        expect(kernel.calls).toEqual([]);
    });

    it('should refuse a retry without sending it when the kernel has no occurrences capability', async () => {
        const kernel = new a_kernel_occurrences_service();
        kernel.capabilities = [];
        await expect(kernel.occurrences.retryQuarantined('order-placed', 'occurrence-1')).rejects.toBeInstanceOf(OccurrencesNotSupported);
        expect(kernel.calls).toEqual([]);
    });
});
