// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when the Chronicle kernel does not support revising events. */
export class RevisionsNotSupported extends Error {
    constructor() {
        super('The Chronicle kernel does not support revising events. Upgrade the kernel to a version that serves event revisions.');
        this.name = 'RevisionsNotSupported';
    }
}
