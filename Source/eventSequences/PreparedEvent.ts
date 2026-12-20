// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventType } from '../events/EventType.js';
import { EventTypeId } from '../events/EventTypeId.js';
import { EventTypeGeneration } from '../events/EventTypeGeneration.js';
import type { IEventSequence } from './IEventSequence.js';

/** What a prepared event keeps for the sequence that prepared it; never exposed to callers. */
interface PreparedEventInternals {
    readonly owner: IEventSequence;
    readonly event: object;
}

const creationToken = {};
const internals = new WeakMap<PreparedEvent, PreparedEventInternals>();

/**
 * An immutable snapshot of an event's serialized content, bound to the event sequence that prepared it.
 * @remarks
 * Create it with {@link IEventSequence.prepare} and reuse it for {@link IEventSequence.appendPrepared} and
 * {@link IEventSequence.verifyContent}. Enrichment providers run only during preparation. The snapshot
 * holds the event's plaintext content; keep it only as long as needed to resolve the append outcome.
 */
export class PreparedEvent {
    /** @internal Create through {@link IEventSequence.prepare}; direct construction throws. */
    constructor(
        token: object,
        owner: IEventSequence,
        event: object,
        readonly eventType: EventType,
        readonly content: string,
        readonly subject: string | undefined,
        readonly tags: readonly string[]
    ) {
        if (token !== creationToken) {
            throw new TypeError('A PreparedEvent can only be created by IEventSequence.prepare.');
        }
        internals.set(this, { owner, event });
        Object.freeze(this);
    }
}

/**
 * Creates the snapshot for a sequence. The event type, tags and event are detached copies, so later changes to
 * the caller's objects cannot alter what is appended or verified.
 */
export function createPreparedEvent(
    owner: IEventSequence,
    event: object,
    eventType: EventType,
    content: string,
    subject: string | undefined,
    tags: readonly string[]
): PreparedEvent {
    const detachedType = Object.freeze(new EventType(
        Object.freeze(new EventTypeId(eventType.id.value)),
        Object.freeze(new EventTypeGeneration(eventType.generation.value)),
        eventType.tombstone));
    return new PreparedEvent(creationToken, owner, deepFreeze(detach(event)), detachedType, content, subject, Object.freeze([...tags]));
}

function detach<T>(value: T, seen = new Map<object, unknown>()): T {
    if (typeof value !== 'object' || value === null) return value;
    const known = seen.get(value);
    if (known !== undefined) return known as T;
    if (value instanceof Date) return new Date(value.getTime()) as T;
    if (value instanceof Map) {
        const copy = new Map();
        seen.set(value, copy);
        value.forEach((v, k) => copy.set(detach(k, seen), detach(v, seen)));
        return copy as T;
    }
    if (value instanceof Set) {
        const copy = new Set();
        seen.set(value, copy);
        value.forEach(v => copy.add(detach(v, seen)));
        return copy as T;
    }
    if (ArrayBuffer.isView(value)) return (value as unknown as { slice(): unknown }).slice() as T;
    const copy = Array.isArray(value) ? [] : Object.create(Object.getPrototypeOf(value));
    seen.set(value, copy);
    for (const key of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
        if ('value' in descriptor) descriptor.value = detach(descriptor.value, seen);
        Object.defineProperty(copy, key, descriptor);
    }
    return copy;
}

function deepFreeze<T>(value: T, seen = new Set<object>()): T {
    if (typeof value !== 'object' || value === null || seen.has(value)) return value;
    seen.add(value);
    if (!ArrayBuffer.isView(value)) {
        for (const key of Reflect.ownKeys(value)) deepFreeze((value as Record<string | symbol, unknown>)[key], seen);
        if (value instanceof Map) value.forEach((v, k) => { deepFreeze(k, seen); deepFreeze(v, seen); });
        if (value instanceof Set) value.forEach(v => deepFreeze(v, seen));
        Object.freeze(value);
    }
    return value;
}

/** Gets the sequence that prepared the event. */
export function preparedEventOwner(prepared: PreparedEvent): IEventSequence | undefined {
    return internals.get(prepared)?.owner;
}

/** Gets the frozen event copy captured by prepare, used for routing, concurrency scopes and notifications; never for serialization. */
export function preparedEventSource(prepared: PreparedEvent): object {
    return internals.get(prepared)!.event;
}
