// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when the Chronicle kernel cannot safely supply or honor a namespace binding. */
export class NamespaceBindingsNotSupported extends Error {
    constructor() {
        super('The Chronicle kernel does not support namespace bindings. Nothing was looked up or removed.');
        this.name = 'NamespaceBindingsNotSupported';
    }
}
