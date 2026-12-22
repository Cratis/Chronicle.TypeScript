// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** A unit of work can record only one effect. */
export class UnitOfWorkEffectReceiptAlreadySet extends Error {
    constructor() {
        super('The unit of work already has a receipt for a different effect.');
        this.name = 'UnitOfWorkEffectReceiptAlreadySet';
    }
}
