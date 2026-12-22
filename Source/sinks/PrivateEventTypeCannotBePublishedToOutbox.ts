// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Thrown when an event type that is not public for this store targets the outbox. */
export class PrivateEventTypeCannotBePublishedToOutbox extends Error {
    constructor(eventType: string, eventStore?: string) {
        const store = eventStore === undefined ? '' : ` for event store '${eventStore}'`;
        super(`Event type '${eventType}' is not public${store} and cannot be published to the outbox. Mark it with @publicEvent or declare the publishing store with @eventStore.`);
        this.name = 'PrivateEventTypeCannotBePublishedToOutbox';
    }
}
