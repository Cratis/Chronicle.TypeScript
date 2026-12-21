// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { ClientObserversRequireKeepAlive } from '../../../connection/ClientObserversRequireKeepAlive.js';
import { OccurrencesNotSupported } from '../../OccurrencesNotSupported.js';
import { aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { a_delivering_event_store } from './given/a_delivering_event_store.js';

const delivery = ['claimOccurrences', 'renewOccurrenceLease', 'completeOccurrence', 'failOccurrence'];

describe('when handlers are discovered but must not deliver', () => {
    it('should register the triggers but neither observe nor claim in a short-lived process', async () => {
        const { store, kernel } = a_delivering_event_store({ shortLived: true });
        kernel.claims.push(aClaim());

        await store.registerArtifacts();
        await new Promise(resolve => setTimeout(resolve, 20));

        expect(kernel.calls.map(call => call.operation)).toEqual(['registerTriggers']);
        store.disposeObservations();
    });

    it('should refuse a client that skips the keep-alive connection before sending anything', async () => {
        const { store, kernel } = a_delivering_event_store({ skipKeepAlive: true });

        await expect(store.registerArtifacts()).rejects.toMatchObject({
            observerKind: 'OccurrenceHandler',
            observerId: 'order-placed'
        });
        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(ClientObserversRequireKeepAlive);
        expect(kernel.calls).toEqual([]);
    });

    it.each(delivery)('should refuse with OccurrencesNotSupported before sending anything when a connection lacks %s', async operation => {
        const { store, kernel } = a_delivering_event_store();
        Reflect.deleteProperty(kernel.connection.occurrences, operation);

        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(OccurrencesNotSupported);

        expect(kernel.calls).toEqual([]);
    });
});
