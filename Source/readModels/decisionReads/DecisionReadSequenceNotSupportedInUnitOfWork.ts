// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Only the event log can be used in a unit of work with decision reads. */
export class DecisionReadSequenceNotSupportedInUnitOfWork extends Error {
    constructor() {
        super('A unit of work with decision reads can only append to the event log.');
    }
}
