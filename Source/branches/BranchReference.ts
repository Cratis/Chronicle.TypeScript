// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { BranchId } from './BranchId.js';
import type { BranchName } from './BranchName.js';

/**
 * Represents a reference to a branch, as an event context carries it.
 */
export interface BranchReference {
    /** The {@link BranchName}. */
    readonly name: BranchName;

    /** The {@link BranchId}. */
    readonly id: BranchId;
}
