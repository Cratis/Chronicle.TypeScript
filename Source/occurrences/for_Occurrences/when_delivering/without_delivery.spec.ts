// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientObserversRequireKeepAlive } from '../../../connection/ClientObserversRequireKeepAlive.js';
import { OccurrencesNotSupported } from '../../OccurrencesNotSupported.js';
import { aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { a_delivering_event_store } from './given/a_delivering_event_store.js';

const delivery = ['claimOccurrences', 'renewOccurrenceLease', 'completeOccurrence', 'failOccurrence', 'observeOccurrences'];

describe('when handlers are discovered but must not deliver', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should register the triggers but neither observe nor claim in a short-lived process', async () => {
        const { store, kernel } = a_delivering_event_store({ shortLived: true });
        kernel.claims.push(aClaim());

        await store.registerArtifacts();
        await vi.advanceTimersByTimeAsync(2_000);

        expect(kernel.calls.map(call => call.operation)).toEqual(['registerTriggers']);
        store.disposeObservations();
    });

    it('should refuse a client that skips the keep-alive connection before sending anything', async () => {
        const { store, kernel, sent } = a_delivering_event_store({ skipKeepAlive: true });

        await expect(store.registerArtifacts()).rejects.toMatchObject({
            observerKind: 'OccurrenceHandler',
            observerId: 'order-placed'
        });
        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(ClientObserversRequireKeepAlive);
        expect(kernel.calls).toEqual([]);
        expect(sent).toEqual([]);
    });
});

describe('when the kernel cannot deliver to the discovered handlers', () => {
    it.each(delivery)('should refuse with OccurrencesNotSupported before any registration write when a connection lacks %s', async operation => {
        const { store, kernel, sent } = a_delivering_event_store();
        Reflect.deleteProperty(kernel.connection.occurrences, operation);

        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(OccurrencesNotSupported);

        expect(kernel.calls).toEqual([]);
        expect(sent).toEqual([]);
    });

    it('should refuse with OccurrencesNotSupported before any registration write when the kernel does not advertise occurrences', async () => {
        const { store, kernel, sent } = a_delivering_event_store();
        kernel.capabilities = [];

        await expect(store.registerArtifacts()).rejects.toBeInstanceOf(OccurrencesNotSupported);

        expect(kernel.calls).toEqual([]);
        expect(sent).toEqual([]);
    });
});

describe('when triggers are discovered without handlers', () => {
    it.each(delivery)('should register them on a connection that lacks %s', async operation => {
        const { store, kernel } = a_delivering_event_store({ handlers: false });
        Reflect.deleteProperty(kernel.connection.occurrences, operation);

        await store.registerArtifacts();

        expect(kernel.calls.map(call => call.operation)).toEqual(['registerTriggers']);
    });
});
