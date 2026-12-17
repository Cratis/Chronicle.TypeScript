// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The decision read and the target event log do not agree on store, namespace or sequence. */
export class DecisionReadTargetMismatch extends Error {
    constructor() {
        super('The decision read targets a different event store, namespace or event sequence.');
    }
}
