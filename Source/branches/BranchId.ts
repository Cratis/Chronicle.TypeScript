// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid } from '@cratis/fundamentals';

/**
 * Represents the identifier the application gives a branch, to get it back by later.
 */
export class BranchId {
    /**
     * Creates a new {@link BranchId}.
     * @param value - The identifier.
     */
    constructor(readonly value: string) {}

    /**
     * Creates a {@link BranchId} from a string, a {@link Guid} or returns the given instance.
     * @param value - The identifier.
     * @returns The {@link BranchId}.
     */
    static from(value: string | Guid | BranchId): BranchId {
        if (value instanceof BranchId) return value;
        return new BranchId(value instanceof Guid ? value.toString() : value);
    }

    /** @inheritdoc */
    toString(): string {
        return this.value;
    }
}
