// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EffectReceiptNotValid } from './EffectReceiptNotValid.js';

/** The kernel reported success for a receipted write but did not return the durable receipt. */
export class EffectReceiptMissing extends EffectReceiptNotValid {
    constructor() {
        super('The kernel did not return the recorded receipt.');
        this.name = 'EffectReceiptMissing';
    }
}
