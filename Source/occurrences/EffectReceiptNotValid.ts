// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when an effect key, outcome or returned receipt is not valid. */
export class EffectReceiptNotValid extends Error {
    /**
     * Creates a new {@link EffectReceiptNotValid}.
     * @param reason - Why the receipt is not valid.
     */
    constructor(reason: string) {
        super(`Invalid effect receipt: ${reason}`);
        this.name = 'EffectReceiptNotValid';
    }
}
