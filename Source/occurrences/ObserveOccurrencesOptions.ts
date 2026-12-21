// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Options for observing the occurrences of a trigger. */
export interface ObserveOccurrencesOptions {
    /** Stops the observation and closes its stream when aborted. */
    readonly signal?: AbortSignal;

    /** When set, caps the completed, quarantined and skipped occurrences in each snapshot to the newest ones. Pending and leased occurrences are always included. */
    readonly limit?: number;
}
