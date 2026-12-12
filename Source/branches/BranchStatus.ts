// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Represents where a branch is in its lifecycle.
 */
export enum BranchStatus {
    /** The branch can be read and appended to. */
    Active = 0,

    /** The lease is about to run out; renew it to keep the branch. */
    Expiring = 1,

    /** The lease ran out: the branch is read-only, and can be renewed or merged within its grace period. */
    Expired = 2,

    /** The branch was merged into its origin, which ended it. */
    Merged = 3,

    /** The branch was discarded on purpose. */
    Discarded = 4,

    /** The grace period passed and the branch's data is gone. */
    Purged = 5
}
