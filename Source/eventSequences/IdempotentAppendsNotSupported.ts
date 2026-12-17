// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** A keyed append is unsupported or the transport changed before dispatch. */
export class IdempotentAppendsNotSupported extends Error {
    constructor(message = 'The connected Chronicle kernel does not support idempotent appends.') {
        super(message);
        this.name = 'IdempotentAppendsNotSupported';
    }
}
