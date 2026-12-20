// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Same-named declarations cannot be combined into a single closing constraint. */
export class ConflictingClosesStreamDeclarations extends Error {
    constructor(readonly constraintName: string) {
        super(`Closing declarations for '${constraintName}' must use the same dimensions and stream identifier property, and cannot share a name with other constraint kinds.`);
        this.name = 'ConflictingClosesStreamDeclarations';
    }
}
