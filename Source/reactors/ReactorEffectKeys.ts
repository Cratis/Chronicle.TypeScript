// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { hashIdempotencyKeyParts, idempotentAppendsCapability } from '../eventSequences/idempotentAppendContracts.js';
import type { IEventLog } from '../eventSequences/IEventLog.js';
import type { ReactorDelivery } from './ReactorDelivery.js';

/** Receives the one-time warning that a reactor's returned events are appended without keys. */
export interface ReactorEffectKeysLogger {
    warn(message: string, fields?: Record<string, unknown>): void;
}

/** The delivery whose returned events are keyed, and where to warn when they cannot be. */
export interface ReactorEffectKeying {
    readonly delivery: ReactorDelivery;
    readonly logger?: ReactorEffectKeysLogger;
}

/** The SDK has no effect epoch yet; .NET's default epoch keeps the derived keys identical to a .NET client's. */
const defaultEffectEpoch = '0';
const reportedUnkeyed = new Set<string>();

/**
 * The .NET ReactorDelivery.ReturnedEffectKey: the same key for every delivery of the same event to the same reactor
 * partition, for the event at a position in the returned value.
 */
export function returnedEffectKey(delivery: ReactorDelivery, index: number): string {
    return hashIdempotencyKeyParts(delivery.reactor, delivery.eventStore, delivery.namespace, delivery.eventSequence,
        delivery.partition, delivery.sequenceNumber.toString(), defaultEffectEpoch, 'returned', String(index));
}

/**
 * Derives a key per returned event, like .NET ReactorEffectKeys.Apply. Without a delivery, or on a kernel without
 * idempotent appends, the events are appended unkeyed; the latter is reported once per reactor.
 */
export async function keysForReturnedEvents(eventLog: IEventLog, keying: ReactorEffectKeying | undefined, count: number): Promise<string[] | undefined> {
    if (!keying) return undefined;
    if (!await eventLog.hasKernelCapability?.(idempotentAppendsCapability)) {
        reportUnkeyed(keying);
        return undefined;
    }
    return Array.from({ length: count }, (_, index) => returnedEffectKey(keying.delivery, index));
}

function reportUnkeyed({ delivery, logger }: ReactorEffectKeying): void {
    if (!logger || reportedUnkeyed.has(delivery.reactor)) return;
    reportedUnkeyed.add(delivery.reactor);
    logger.warn('The kernel does not support idempotent appends; events returned by the reactor are appended without idempotency keys, so a repeated delivery can append them again.',
        { reactorId: delivery.reactor });
}
