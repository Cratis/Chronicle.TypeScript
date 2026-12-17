// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** An enrolled decision read requires an ambient unit of work. */
export class DecisionReadRequiresUnitOfWork extends Error {
    constructor() {
        super('A decision read requires an ambient unit of work.');
    }
}
