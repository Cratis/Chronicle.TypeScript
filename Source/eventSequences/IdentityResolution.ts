// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The read-time outcome of resolving a caused-by identity. */
export enum IdentityResolution {
    resolved = 'resolved',
    nameUnavailable = 'nameUnavailable',
    missing = 'missing',
    notSet = 'notSet',
    system = 'system'
}
