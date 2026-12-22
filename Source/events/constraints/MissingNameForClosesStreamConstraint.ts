// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The empty constraint name is reserved for manual closures. */
export class MissingNameForClosesStreamConstraint extends Error {
    constructor() {
        super('A closing constraint must have a non-empty owner name; the empty name is reserved for manual closures.');
        this.name = 'MissingNameForClosesStreamConstraint';
    }
}
