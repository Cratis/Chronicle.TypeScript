// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** A decision read cannot be enrolled once the unit of work starts completing. */
export class DecisionReadAfterCompletion extends Error {
    constructor() {
        super('A decision read cannot be enrolled while the unit of work is completing or after it completed.');
    }
}
