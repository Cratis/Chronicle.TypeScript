// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The kernel does not support reading erased property paths. */
export class ErasedPropertiesReadsNotSupported extends Error {
    constructor() {
        super('The Chronicle kernel does not support reading erased property paths.');
        this.name = 'ErasedPropertiesReadsNotSupported';
    }
}
