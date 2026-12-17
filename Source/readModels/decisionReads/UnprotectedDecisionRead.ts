// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** An ordinary read cannot be used as a decision guard. */
export class UnprotectedDecisionRead extends Error {
    constructor() {
        super('An unprotected read cannot be used as a decision guard.');
    }
}
