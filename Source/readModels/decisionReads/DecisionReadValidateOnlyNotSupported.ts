// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The kernel rejected the validate-only batch without validating the guards. */
export class DecisionReadValidateOnlyNotSupported extends Error {
    constructor() {
        super('The kernel does not support validate-only decision reads.');
    }
}
