// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The error thrown when an observer's handled event types declare multiple source stores. */
export class MultipleEventStoresDefined extends Error {
    /**
     * Creates a new {@link MultipleEventStoresDefined}.
     * @param observerName - The name of the observer.
     * @param eventStores - The conflicting source stores.
     */
    constructor(observerName: string, eventStores: readonly string[]) {
        super(`Observer '${observerName}' handles event types from multiple event stores: ${eventStores.map(store => `'${store}'`).join(', ')}. An observer can only observe events from a single event store.`);
        this.name = 'MultipleEventStoresDefined';
    }
}
