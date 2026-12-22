// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The connected kernel does not support closed stream scopes. */
export class ClosedStreamScopesNotSupported extends Error {
    constructor() {
        super('The Chronicle kernel does not support closed stream scopes.');
        this.name = 'ClosedStreamScopesNotSupported';
    }
}
