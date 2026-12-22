// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EffectReceipt } from './EffectReceipt.js';
import type { EffectReceiptStatus } from './EffectReceiptStatus.js';

/** The result of recording an effect receipt: whether this attempt recorded it, and the receipt that won. */
export interface EffectReceiptResult {
    /** Whether this attempt recorded the receipt or another attempt already had. */
    readonly status: EffectReceiptStatus;

    /** The first durable receipt, including its winning response. */
    readonly receipt: EffectReceipt;
}
