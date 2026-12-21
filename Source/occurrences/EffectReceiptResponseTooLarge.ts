// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when an effect receipt response exceeds 64 KiB of UTF-8 JSON. Nothing was sent. */
export class EffectReceiptResponseTooLarge extends Error {
    constructor() {
        super('An effect receipt response must not exceed 64 KiB of UTF-8 JSON.');
        this.name = 'EffectReceiptResponseTooLarge';
    }
}
