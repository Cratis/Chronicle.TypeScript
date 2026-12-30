// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { SecretScope } from './SecretScope.js';

/**
 * Describes a stored secret. A secret's value is write-only, so there is never a value here.
 */
export interface SecretDescription {
    /** The name operations refer to the secret by. */
    readonly name: string;

    /** The scope the secret is visible in. */
    readonly scope: SecretScope;

    /** The namespace of a namespace scoped secret; empty otherwise. */
    readonly namespace: string;

    /** When the secret was last set, as the ISO 8601 text the kernel returned; empty when the kernel did not say. */
    readonly modified: string;
}
