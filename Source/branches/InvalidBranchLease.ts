// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { BranchLease } from './BranchLease.js';

/**
 * The error that is thrown when a branch lease is missing, or has a duration or a grace period that is not positive.
 */
export class InvalidBranchLease extends Error {
    /**
     * Creates a new {@link InvalidBranchLease}.
     * @param lease - The lease that was refused, if any.
     */
    constructor(readonly lease: BranchLease | undefined) {
        super(lease
            ? `A branch lease needs a positive duration and grace period; got ${lease.duration} ms and ${lease.gracePeriod} ms.`
            : 'A branch needs a lease; there is no default.');
        this.name = 'InvalidBranchLease';
    }
}
