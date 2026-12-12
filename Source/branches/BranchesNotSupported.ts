// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The error that is thrown when an event store cannot open the event store of a rehearsal or branch, because it was
 * not created by a Chronicle client.
 */
export class BranchesNotSupported extends Error {
    /**
     * Creates a new {@link BranchesNotSupported}.
     * @param eventStore - The name of the event store.
     */
    constructor(readonly eventStore: string) {
        super(`The event store '${eventStore}' was not created by a Chronicle client and cannot open rehearsals and branches.`);
        this.name = 'BranchesNotSupported';
    }
}
