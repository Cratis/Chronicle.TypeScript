// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createHash } from 'node:crypto';
import {
    AppendOutcome as WireOutcome, IdempotencyConflictReason as WireReason,
    type AppendManyOnceResponse, type IdempotencyKeyConflict as WireConflict
} from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { EventType } from '../events/EventType.js';
import { EventTypeId } from '../events/EventTypeId.js';
import { EventTypeGeneration } from '../events/EventTypeGeneration.js';
import { hasEventType } from '../events/eventTypeDecorator.js';
import { AppendOutcome } from './AppendOutcome.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import { IdempotencyConflictReason } from './IdempotencyConflictReason.js';
import type { IdempotencyKeyConflict } from './IdempotencyKeyConflict.js';
import { IdempotentAppendsNotSupported } from './IdempotentAppendsNotSupported.js';

/** The kernel capability required for the keyed append RPCs. */
export const idempotentAppendsCapability = 'idempotent-appends';

/**
 * The kernel capability advertising that keyed batches keep decision guards on sources the batch does not write.
 * Kernels before 19.243 dropped those guard-only scopes on the keyed path, so a guarded batch is keyed only with it.
 */
export const keyedAppendGuardsCapability = 'keyed-append-guards';

/** Keys are measured in UTF-16 code units, like the .NET and kernel contracts. */
export function validateIdempotencyKey(key: string): void {
    const length = typeof key === 'string' ? key.length : 0;
    if (length === 0 || length > 512) {
        throw new RangeError('An idempotency key must be a string of 1 to 512 characters.');
    }
}

/** Require a decorated event type rather than sending the unknown type on a keyed append. */
export function validateIdempotentAppendEvent(event: object): void {
    if (typeof event?.constructor !== 'function' || !hasEventType(event.constructor)) {
        throw new TypeError('A keyed append requires an event decorated with @eventType.');
    }
}

/** Match the .NET length-prefixed UTF-8 hash for keys derived from a batch key. */
export function keyForBatchIndex(key: string, index: number): string {
    return hashIdempotencyKeyParts(key, 'batch', String(index));
}

/** The .NET IdempotencyKeyHashing.Hash: SHA-256 of length-prefixed parts, as upper-case hex. */
export function hashIdempotencyKeyParts(...parts: string[]): string {
    const input = parts.map(part => `${part.length}:${part}|`).join('');
    return createHash('sha256').update(input, 'utf8').digest('hex').toUpperCase();
}

/** A silo without the RPC must not cause a fallback to an unkeyed append. */
export async function sendIdempotentAppend<T>(send: () => Promise<T>): Promise<T> {
    try {
        return await send();
    } catch (error) {
        if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new IdempotentAppendsNotSupported();
        throw error;
    }
}

/** Map the settlement codes without exposing the generated contract enum. */
export function toAppendOutcome(outcome: WireOutcome = WireOutcome.Committed): AppendOutcome {
    switch (outcome) {
        case WireOutcome.Committed: return AppendOutcome.appended;
        case WireOutcome.AlreadyAppended: return AppendOutcome.alreadyAppended;
        case WireOutcome.AlreadyAppendedAfterErasure: return AppendOutcome.alreadyAppendedAfterErasure;
        default: throw new Error('The Chronicle kernel returned an unknown append outcome.');
    }
}

/** A refused batch can have no sequence numbers; surface its rejection on every input event. */
export function keyedBatchSequenceNumbers(response: AppendManyOnceResponse, eventCount: number): bigint[] {
    const numbers = response.SequenceNumbers ?? [];
    if (numbers.length === eventCount) return numbers;
    if (numbers.length === 0 && hasKeyedBatchRejection(response)) return Array<bigint>(eventCount).fill(0n);
    throw new Error('Append many events once returned an unexpected number of sequence numbers.');
}

function hasKeyedBatchRejection(response: AppendManyOnceResponse): boolean {
    return [response.ConstraintViolations, response.Errors, response.ConcurrencyViolations, response.IdempotencyConflicts]
        .some(details => (details?.length ?? 0) > 0);
}

/** Preserve received keys as-is; a future reason is treated as unverifiable. */
export function toIdempotencyConflict(conflict: WireConflict): IdempotencyKeyConflict {
    return {
        key: conflict.Key,
        existingSequenceNumber: new EventSequenceNumber(conflict.ExistingSequenceNumber),
        storedEventType: new EventType(new EventTypeId(conflict.StoredEventTypeId), new EventTypeGeneration(conflict.StoredEventTypeGeneration)),
        requestedGeneration: new EventTypeGeneration(conflict.RequestedGeneration),
        reason: toConflictReason(conflict.Reason)
    };
}

function toConflictReason(reason: WireReason): IdempotencyConflictReason {
    switch (reason) {
        case WireReason.Content: return IdempotencyConflictReason.content;
        case WireReason.Generation: return IdempotencyConflictReason.generation;
        default: return IdempotencyConflictReason.unverifiable;
    }
}
