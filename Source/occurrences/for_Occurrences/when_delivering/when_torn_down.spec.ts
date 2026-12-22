// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import { ConnectionLifecycle } from '../../../connection/ConnectionLifecycle.js';
import { Occurrences } from '../../Occurrences.js';
import { a_delivery_kernel, aClaim } from '../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { noArtifacts } from '../../for_TriggerRegistry/given/an_event_store.js';
import { OrderPlaced, OrderPlacedHandler, a_delivering_event_store, gate, handled } from './given/a_delivering_event_store.js';

describe('when delivery is torn down', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should stop running workers and handlers when the connection fails terminally, and never start again', async () => {
        const { store, kernel, lifecycle } = a_delivering_event_store();
        gate.block = true;
        kernel.claims.push(aClaim());
        await store.registerArtifacts();
        await vi.advanceTimersByTimeAsync(0);
        expect(handled).toHaveLength(1);
        expect(kernel.wakes.live).toBe(1);

        await lifecycle.failed(new Error('recovery stopped'), () => {});
        await vi.advanceTimersByTimeAsync(0);

        expect(handled[0].context.signal.aborted).toBe(true);
        expect(kernel.wakes.live).toBe(0);
        expect(kernel.operationsNamed('completeOccurrence')).toEqual([]);

        gate.releases.splice(0).forEach(release => release());
        await store.registerArtifacts();
        await vi.advanceTimersByTimeAsync(5_000);
        expect(kernel.wakes.opened).toBe(1);
    });

    it('should not start workers when registration completes after disposal', async () => {
        const kernel = new a_delivery_kernel();
        const artifacts = { ...noArtifacts, triggers: [OrderPlaced], occurrenceHandlers: [OrderPlacedHandler] } as IClientArtifactsProvider;
        const occurrences = new Occurrences('store', 'tenant-a', kernel.connection, artifacts, {
            lifecycle: new ConnectionLifecycle(),
            enabled: () => true,
            store: () => ({}) as never
        });
        kernel.claims.push(aClaim());
        handled.length = 0;
        occurrences.discover();

        occurrences.dispose();
        await occurrences.register();
        await occurrences.startDelivery();
        await vi.advanceTimersByTimeAsync(5_000);

        expect(kernel.operationsNamed('observeOccurrences')).toEqual([]);
        expect(kernel.operationsNamed('claimOccurrences')).toEqual([]);
        expect(handled).toEqual([]);
    });
});
