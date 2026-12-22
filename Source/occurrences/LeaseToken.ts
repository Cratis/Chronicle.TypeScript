// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Identifies the claim on an occurrence that wrote an effect receipt: the occurrence and the lease epoch of the claim. */
export interface LeaseToken {
    /** The occurrence the lease was taken on. */
    readonly occurrenceId: string;

    /** The epoch of the lease; each successive claim on the occurrence has a higher epoch. */
    readonly epoch: bigint;
}
