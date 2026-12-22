// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Describes where an occurrence is in its delivery. */
export enum OccurrenceState {
    /** Waiting to be claimed. */
    pending = 0,

    /** Claimed by a worker that holds its lease. */
    leased = 1,

    /** Delivered and completed. */
    completed = 2,

    /** Failed too often and waiting for an operator to retry it. */
    quarantined = 3,

    /** Skipped without delivery. */
    skipped = 4
}
