// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The error thrown when an observer declares both a source store and an explicit sequence. */
export class EventStoreCannotBeCombinedWithExplicitEventSequence extends Error {
    /**
     * Creates a new {@link EventStoreCannotBeCombinedWithExplicitEventSequence}.
     * @param observerName - The name of the observer.
     * @param eventStore - The observer's declared source store.
     * @param eventSequenceId - The observer's explicit sequence.
     */
    constructor(observerName: string, eventStore: string, eventSequenceId: string) {
        super(`Observer '${observerName}' combines @eventStore('${eventStore}') with explicit event sequence '${eventSequenceId}'. Remove the explicit event sequence configuration to use event store based inbox routing.`);
        this.name = 'EventStoreCannotBeCombinedWithExplicitEventSequence';
    }
}
