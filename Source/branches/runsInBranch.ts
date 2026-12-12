// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { BranchName } from './BranchName.js';

/** Metadata key used to store the branch names a reactor runs in. */
const RUNS_IN_BRANCH_METADATA_KEY = 'chronicle:runsInBranch';

/**
 * TypeScript decorator that lets a reactor run in branches with a name. This is the TypeScript equivalent of the C#
 * `[RunsInBranch]` attribute.
 *
 * A branch is for trying things out without effects, so no reactor runs in a branch unless it opts in for the name
 * of that branch. Apply the decorator more than once to run in branches with different names. Reactors always run in
 * rehearsals, where the event context carries the rehearsal.
 *
 * @param name - The name of the branches the reactor runs in.
 * @returns A class decorator.
 *
 * @example
 * ```typescript
 * @reactor()
 * @runsInBranch('Simulation')
 * class QuoteCalculator {
 *     async quoteRequested(event: QuoteRequested, context: EventContext): Promise<void> { }
 * }
 * ```
 */
export function runsInBranch(name: string | BranchName): ClassDecorator {
    const branch = BranchName.from(name).value;
    return (target: object) => {
        const existing = getBranchesRunIn(target as Function);
        if (!existing.includes(branch)) {
            Reflect.defineMetadata(RUNS_IN_BRANCH_METADATA_KEY, [...existing, branch], target);
        }
    };
}

/**
 * Gets the names of the branches a reactor opted in to run in with {@link runsInBranch}.
 * @param target - The reactor class.
 * @returns The branch names, or an empty array when it opted in for none.
 */
export function getBranchesRunIn(target: Function): readonly string[] {
    return (Reflect.getOwnMetadata(RUNS_IN_BRANCH_METADATA_KEY, target) as string[] | undefined) ?? [];
}

/**
 * Checks whether a reactor runs in branches with a name. Branch names compare exactly.
 * @param target - The reactor class.
 * @param branch - The name of the branch.
 * @returns True when the reactor opted in for the branch name.
 */
export function runsIn(target: Function, branch: string | BranchName): boolean {
    return getBranchesRunIn(target).includes(BranchName.from(branch).value);
}
