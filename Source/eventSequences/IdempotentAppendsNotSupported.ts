// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The connected kernel cannot safely accept appends with an idempotency key. */
export class IdempotentAppendsNotSupported extends Error {
    constructor() {
        super('The connected Chronicle kernel does not support idempotent appends.');
        this.name = 'IdempotentAppendsNotSupported';
    }
}
