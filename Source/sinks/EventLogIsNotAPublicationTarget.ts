// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Thrown when an event publication targets the event log. */
export class EventLogIsNotAPublicationTarget extends Error {
    constructor(eventType: string) {
        super(`Event type '${eventType}' cannot be published to the event log; publish to the outbox or another sequence.`);
        this.name = 'EventLogIsNotAPublicationTarget';
    }
}
