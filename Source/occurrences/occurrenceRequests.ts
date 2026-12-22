// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { TriggerNotValid } from './TriggerNotValid.js';

// The built-in lifecycle triggers are recorded by the host, never through application ingress.
const lifecycleTriggers = new Set(['startup', 'shutdown']);
const maximumLimit = 2 ** 31 - 1;

// The characters .NET char.IsWhiteSpace accepts, so an identity the .NET client calls blank is blank here too.
const dotNetWhiteSpace = /^[\t\n\v\f\r\u0085\p{Zs}\p{Zl}\p{Zp}]*$/u;

/**
 * Validates an application occurrence before anything is sent and serializes its payload.
 * @param trigger - The trigger identity.
 * @param payload - The payload to serialize as JSON.
 * @param idempotencyId - The ingress identity.
 * @returns The serialized payload.
 */
export function toRecordedTrigger(trigger: string, payload: unknown, idempotencyId: string): string {
    requireTrigger(trigger);
    if (dotNetWhiteSpace.test(idempotencyId)) throw new TriggerNotValid('An occurrence idempotency identity must not be empty.');
    if (lifecycleTriggers.has(trigger)) throw new TriggerNotValid('Lifecycle triggers are recorded by host startup or EndActivation, not application ingress.');
    const serialized = serialize(payload);
    if (serialized === undefined) throw new TriggerNotValid('The trigger payload must be serializable as JSON.');
    return serialized;
}

/**
 * Validates an observation limit, where 0 means no limit.
 * @param limit - The requested limit.
 * @returns The limit to send.
 */
export function toLimit(limit: number = 0): number {
    const withinRange = Number.isInteger(limit) && limit >= 0 && limit <= maximumLimit;
    if (!withinRange) throw new RangeError(`The limit must be a non-negative integer of at most ${maximumLimit}.`);
    return limit;
}

/**
 * Refuses a blank trigger identity.
 * @param trigger - The trigger identity.
 */
export function requireTrigger(trigger: string): void {
    if (dotNetWhiteSpace.test(trigger)) throw new TriggerNotValid('The trigger identity must not be empty.');
}

function serialize(payload: unknown): string | undefined {
    try {
        return JSON.stringify(payload);
    } catch {
        return undefined;
    }
}
