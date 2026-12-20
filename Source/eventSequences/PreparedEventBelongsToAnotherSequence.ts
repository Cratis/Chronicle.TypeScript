// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** A {@link PreparedEvent} was used with an event sequence other than the one that prepared it. */
export class PreparedEventBelongsToAnotherSequence extends Error {
    constructor(message = 'Use the event sequence that prepared this event for append and verification.') {
        super(message);
        this.name = 'PreparedEventBelongsToAnotherSequence';
    }
}
