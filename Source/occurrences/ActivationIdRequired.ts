// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** An application activation must have a stable, non-blank identifier. */
export class ActivationIdRequired extends Error {
    constructor() {
        super('An activation identifier is required for lifecycle occurrences.');
        this.name = 'ActivationIdRequired';
    }
}
