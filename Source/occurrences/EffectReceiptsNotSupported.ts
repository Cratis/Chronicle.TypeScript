// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when the connected kernel has not advertised effect receipt support. The receipt was not sent. */
export class EffectReceiptsNotSupported extends Error {
    constructor() {
        super('The connected kernel or client implementation has not advertised atomic effect receipt support. No unreceipted append is permitted.');
        this.name = 'EffectReceiptsNotSupported';
    }
}
