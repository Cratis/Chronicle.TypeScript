// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { EffectKey } from './EffectKey.js';
import type { EffectOutcome } from './EffectOutcome.js';
import type { EffectReceipt } from './EffectReceipt.js';
import type { EffectReceiptResult } from './EffectReceiptResult.js';
import type { ObserveOccurrencesOptions } from './ObserveOccurrencesOptions.js';
import type { OccurrenceRecordResult } from './OccurrenceRecordResult.js';
import type { OccurrenceSnapshot } from './OccurrenceSnapshot.js';

/** Provides the occurrences and occurrence effect receipts of the namespace the event store is bound to. */
export interface IOccurrences {
    /** Records shutdown for the supplied activation without waiting for handlers to finish. */
    endActivation?(activationId: string): Promise<void>;

    /**
     * Records an application trigger in this namespace. This is an in-process API, not a public trigger endpoint.
     * The call is sent once and never resent automatically; retrying with the same identity and payload is safe.
     * @param trigger - The identity of a trigger registered with the kernel.
     * @param payload - The plaintext payload, serialized as JSON, without personal data or secrets.
     * @param idempotencyId - A stable identity for this ingress, reused on retries.
     * @returns The durable ingress outcome, including identity conflicts and payloads the kernel refuses.
     * @throws {@link OccurrencesNotSupported} when the kernel has not advertised occurrence support. Nothing was sent.
     * @throws {@link TriggerNotValid} when the trigger or idempotency identity is blank, the trigger is a lifecycle trigger, or the payload cannot be serialized as JSON. Nothing was sent.
     */
    record(trigger: string, payload: unknown, idempotencyId: string): Promise<OccurrenceRecordResult>;

    /**
     * Reads the current delivery state of an occurrence in this namespace.
     * @param id - The occurrence identity.
     * @returns The snapshot, or undefined when no such occurrence exists.
     * @throws {@link OccurrencesNotSupported} when the kernel has not advertised occurrence support. Nothing was sent.
     * @throws {@link TriggerNotValid} when the kernel answers with another occurrence or a snapshot this client cannot read.
     */
    getOccurrence(id: string): Promise<OccurrenceSnapshot | undefined>;

    /**
     * Observes the occurrences of a trigger in this namespace, yielding the current snapshot first and again after each change.
     * Ending iteration or aborting the signal closes the stream.
     * @param trigger - The trigger identity.
     * @param options - Optional cancellation and a cap on finished occurrences.
     * @returns An async iterable of occurrence snapshots.
     * @throws {@link TriggerNotValid} when the trigger is blank, or during iteration when a snapshot cannot be read.
     * @throws RangeError when the limit is not a non-negative 32-bit integer.
     * @throws {@link OccurrencesNotSupported} during iteration when the kernel has not advertised occurrence support. Nothing was sent.
     */
    observeOccurrences(trigger: string, options?: ObserveOccurrencesOptions): AsyncIterable<OccurrenceSnapshot[]>;

    /**
     * Requests a retry of a quarantined occurrence in this namespace. The kernel authorizes and audits the retry.
     * @param trigger - The trigger identity or its discovered payload class.
     * @param occurrenceId - The identity of the quarantined occurrence.
     * @returns True when the kernel moved the occurrence back into delivery.
     * @throws {@link OccurrencesNotSupported} when the kernel does not advertise or implement occurrences.
     * @throws {@link TriggerNotValid} when the trigger is blank or its payload class was not discovered.
     */
    retryQuarantined?(trigger: string | Constructor, occurrenceId: string): Promise<boolean>;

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
