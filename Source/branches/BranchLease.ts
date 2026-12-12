// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { InvalidBranchLease } from './InvalidBranchLease.js';

/**
 * Represents the lease that holds a branch. A branch has no default lease and no upper limit: the application decides.
 * The lease is renewed by appending to the branch or explicitly; when it runs out the branch is read-only for the
 * grace period, and can still be renewed or merged, before it is purged.
 */
export class BranchLease {
    /**
     * Creates a new {@link BranchLease}.
     * @param duration - How long the branch lives without activity, in milliseconds.
     * @param gracePeriod - How long an expired branch can still be renewed or merged before it is purged, in milliseconds.
     */
    constructor(readonly duration: number, readonly gracePeriod: number) {}

    /**
     * Ensures the lease is usable: both the duration and the grace period must be positive.
     * @returns The lease.
     * @throws {@link InvalidBranchLease} when the lease is not usable.
     */
    ensureValid(): BranchLease {
        if (!isPositive(this.duration) || !isPositive(this.gracePeriod)) {
            throw new InvalidBranchLease(this);
        }
        return this;
    }
}

function isPositive(milliseconds: number): boolean {
    return typeof milliseconds === 'number' && Number.isFinite(milliseconds) && milliseconds > 0;
}
