// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The decision read and an explicit concurrency scope guard the same key. */
export class DecisionReadConflictsWithConcurrencyScope extends Error {
    constructor(readonly eventSourceId: string) {
        super(`Event source '${eventSourceId}' cannot have both a decision read and an explicit concurrency scope in the same unit of work.`);
    }
}
