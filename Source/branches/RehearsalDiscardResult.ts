// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Describes what discarding a rehearsal would remove, as previewed by {@link IBranches.discardRehearsal}.
 */
export interface RehearsalDiscardResult {
    /** The namespace the rehearsal keeps its events and read models in. */
    readonly scopedNamespace: string;

    /** The database that holds the rehearsal's events, or undefined when the kernel reports none. */
    readonly eventStoreDatabase: string | undefined;

    /** The read model containers the rehearsal owns. */
    readonly readModelContainers: string[];
}
