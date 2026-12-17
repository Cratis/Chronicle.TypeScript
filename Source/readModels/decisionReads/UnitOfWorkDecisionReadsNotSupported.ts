// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The current unit of work does not support decision-read enrollment. */
export class UnitOfWorkDecisionReadsNotSupported extends Error {
    constructor() {
        super('The current unit of work does not support enrolling decision reads.');
    }
}
