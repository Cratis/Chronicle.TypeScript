// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createHash, randomUUID } from 'node:crypto';
import { ActivationIdRequired } from './ActivationIdRequired.js';
import type { ActivationScope } from './ActivationScope.js';
const dotNetWhiteSpace = /^[\t\n\v\f\r\u0085\p{Zs}\p{Zl}\p{Zp}]*$/u;

let processActivationId: string | undefined;

/** @internal Resolves one stable identity for the lifetime of this process, or the caller's deployment. */
export function resolveActivationId(scope: ActivationScope, id?: string): string {
    if (scope === 'perProcess') return processActivationId ??= randomUUID();
    return requireActivationId(id);
}

/** @internal Refuses the same blank activation IDs as the kernel. */
export function requireActivationId(id: string | undefined): string {
    if (id === undefined || dotNetWhiteSpace.test(id)) throw new ActivationIdRequired();
    return id;
}

/** @internal The kernel's length-prefixed shutdown identity; namespace is omitted in application scope. */
export function lifecycleIdentity(kind: 'startup' | 'shutdown', activationId: string, namespace?: string): string {
    const parts = namespace === undefined ? [kind, activationId] : [kind, activationId, namespace];
    return createHash('sha256').update(parts.map(part => `${part.length}:${part}|`).join(''), 'utf8').digest('hex').toUpperCase();
}
