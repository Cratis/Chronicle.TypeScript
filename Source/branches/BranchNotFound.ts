// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { BranchId } from './BranchId.js';
import type { BranchName } from './BranchName.js';

/**
 * The error that is thrown when a branch the kernel just changed cannot be read back.
 */
export class BranchNotFound extends Error {
    /**
     * Creates a new {@link BranchNotFound}.
     * @param branch - The {@link BranchName}.
     * @param id - The {@link BranchId}.
     */
    constructor(readonly branch: BranchName, readonly id: BranchId) {
        super(`There is no branch named '${branch.value}' with id '${id.value}'.`);
        this.name = 'BranchNotFound';
    }
}
