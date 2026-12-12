// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { RehearsalName } from './RehearsalName.js';

/** The separator between a namespace and the rehearsal or branch it is scoped to. */
export const branchNamespaceSeparator = '~';

/**
 * Gets the namespace a rehearsal of a namespace is addressed as: `{namespace}~{rehearsal}`, with the rehearsal lowercased.
 * @param namespace - The namespace the rehearsal belongs to.
 * @param rehearsal - The rehearsal.
 * @returns The namespace the rehearsal is addressed as.
 */
export function rehearsalNamespace(namespace: string, rehearsal: string | RehearsalName): string {
    return `${namespace}${branchNamespaceSeparator}${RehearsalName.ensureValid(rehearsal).value.toLowerCase()}`;
}

/**
 * Checks whether a namespace addresses a branch, which is `{namespace}~{origin}~{branch}`, as opposed to production
 * or a rehearsal.
 * @param namespace - The namespace.
 * @returns True when the namespace addresses a branch.
 */
export function isBranchNamespace(namespace: string | undefined): boolean {
    return (namespace ?? '').split(branchNamespaceSeparator).length === 3;
}
