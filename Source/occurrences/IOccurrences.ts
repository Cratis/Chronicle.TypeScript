// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EffectKey } from './EffectKey.js';
import type { EffectOutcome } from './EffectOutcome.js';
import type { EffectReceipt } from './EffectReceipt.js';
import type { EffectReceiptResult } from './EffectReceiptResult.js';

/** Provides the occurrence effect receipts of the namespace the event store is bound to. */
export interface IOccurrences {
    /**
     * Looks up the first durable outcome of an effect, without executing the effect again.
     * @param key - The effect key.
     * @returns The stored receipt, or undefined when none exists.
     * @throws {@link EffectReceiptsNotSupported} when the kernel has not advertised effect receipt support. The receipt was not sent.
     * @throws {@link EffectReceiptNotValid} when the key is invalid or the kernel answers with a receipt for another effect.
     */
    getEffectReceipt(key: EffectKey): Promise<EffectReceipt | undefined>;

    /**
     * Records a terminal refusal, or a successful effect that appended no events.
     * @param key - The effect key.
     * @param outcome - A {@link NoEvents} or {@link Refused} outcome. An {@link Appended} outcome is only written through a unit of work.
     * @param response - Optional plaintext JSON response, without personal data or secrets.
     * @returns The first durable receipt, including its winning response.
     * @throws {@link EffectReceiptsNotSupported} when the kernel has not advertised effect receipt support. The receipt was not sent.
     * @throws {@link EffectReceiptResponseTooLarge} when the response exceeds 64 KiB of UTF-8 JSON. Nothing was sent.
     * @throws {@link EffectReceiptNotValid} when the key, outcome or response is invalid.
     */
    recordEffectReceipt(key: EffectKey, outcome: EffectOutcome, response?: unknown): Promise<EffectReceiptResult>;
}
