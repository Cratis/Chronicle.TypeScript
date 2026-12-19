// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FailedPartition } from '../observation/FailedPartition.js';

/** The result of waiting for projections to catch up. */
export interface ProjectionCaughtUpResult {
    /** Whether every requested projection caught up with the events it handles as of the call. */
    readonly isCaughtUp: boolean;

    /** Whether the server or client deadline passed before every projection caught up. */
    readonly timedOut: boolean;

    /** Failed partitions Chronicle reported for the requested projections. */
    readonly failedPartitions: readonly FailedPartition[];

    /** The identifiers of projections Chronicle reported as not yet caught up. Empty when the client deadline passed. */
    readonly outstandingProjections: readonly string[];
}
