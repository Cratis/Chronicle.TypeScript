// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { IdentityResolution } from './IdentityResolution.js';

/** Current caused-by identity details, without using the subject as a fallback name. */
export interface ResolvedIdentity {
    readonly subject: string;
    readonly name: string;
    readonly userName: string;
    readonly resolution: IdentityResolution;
    readonly onBehalfOf?: ResolvedIdentity;
}
