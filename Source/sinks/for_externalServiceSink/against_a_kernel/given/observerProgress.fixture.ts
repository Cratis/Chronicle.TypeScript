// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ChronicleConnection } from '../../../../connection/index.js';
import type { IEventStore } from '../../../../IEventStore.js';

/** An observer as the kernel reports it. */
export interface ObserverProgress {
    readonly id: string;
    readonly isReplayable: boolean;
}

async function poll<T>(read: () => Promise<T | undefined>, description: string, timeoutMs = 30_000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const value = await read();
        if (value !== undefined) return value;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${description}`);
        await new Promise(resolve => setTimeout(resolve, 100));
    }
}

/**
 * Finds the observer whose id contains a fragment.
 * @param store - The event store the observer belongs to.
 * @param storeName - The name of the event store.
 * @param fragment - Part of the lower-cased observer id.
 * @returns The observer.
 */
export async function findObserver(store: IEventStore, storeName: string, fragment: string): Promise<ObserverProgress> {
    const connection = (store as unknown as { _connection: ChronicleConnection })._connection;
    return poll(async () => {
        const response = await connection.observers.getObservers({ EventStore: storeName, Namespace: 'Default' });
        const observer = (response.items ?? []).find(_ => _.Id.toLowerCase().includes(fragment));
        return observer === undefined ? undefined : { id: observer.Id, isReplayable: observer.IsReplayable };
    }, `an observer with '${fragment}' in its id`);
}

/**
 * Waits until an observer has handled an event, so that what it wrote to a sink can be asserted. Completion of an append
 * does not cover a projection or reducer storing into an external service.
 * @param store - The event store the observer belongs to.
 * @param storeName - The name of the event store.
 * @param observerId - The observer.
 * @param sequenceNumber - The event sequence number it must have handled.
 */
export async function waitForObserverToHandle(store: IEventStore, storeName: string, observerId: string, sequenceNumber: bigint): Promise<void> {
    const connection = (store as unknown as { _connection: ChronicleConnection })._connection;
    await poll(async () => {
        const observer = await connection.observers.getObserverInformation({
            EventStore: storeName, Namespace: 'Default', ObserverId: observerId, EventSequenceId: 'event-log'
        }, { signal: AbortSignal.timeout(5_000) });
        return observer.LastHandledEventSequenceNumber >= sequenceNumber ? true : undefined;
    }, `${observerId} to handle ${sequenceNumber}`);
}
