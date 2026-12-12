// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Represents the name of a branch: what kind of work it holds, for instance `Simulation`. Several branches can share
 * a name; each has its own {@link BranchId}.
 */
export class BranchName {
    /**
     * Creates a new {@link BranchName}.
     * @param value - The name.
     */
    constructor(readonly value: string) {}

    /**
     * Creates a {@link BranchName} from a string or returns the given instance.
     * @param value - The name.
     * @returns The {@link BranchName}.
     */
    static from(value: string | BranchName): BranchName {
        return value instanceof BranchName ? value : new BranchName(value);
    }

    /** @inheritdoc */
    toString(): string {
        return this.value;
    }
}
