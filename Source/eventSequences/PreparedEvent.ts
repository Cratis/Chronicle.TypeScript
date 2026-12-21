// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { JsonSerializer, type Constructor } from '@cratis/fundamentals';
import { EventType } from '../events/EventType.js';
import { EventTypeId } from '../events/EventTypeId.js';
import { EventTypeGeneration } from '../events/EventTypeGeneration.js';
import type { NamedTag } from '../events/NamedTag.js';
import type { IEventSequence } from './IEventSequence.js';

/** What a prepared event keeps for the sequence that prepared it; never exposed to callers. */
interface PreparedEventInternals {
    readonly owner: IEventSequence;
    readonly constructor: Constructor<object>;
    readonly captured: string;
    readonly audience: readonly NamedTag[];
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
        eventConstructor: Constructor<object>,
        captured: string,
        audience: readonly NamedTag[],
        readonly eventType: EventType,
        readonly content: string,
        readonly subject: string | undefined,
        readonly tags: readonly string[]
    ) {
        if (token !== creationToken) {
            throw new TypeError('A PreparedEvent can only be created by IEventSequence.prepare.');
        }
        internals.set(this, { owner, constructor: eventConstructor, captured, audience });
        Object.freeze(this);
    }
}

/**
 * Creates the snapshot for a sequence. It keeps only immutable data: detached copies of the event type and tags,
 * and the event's constructor, serialized content and audience tags. The caller's event is never retained.
 */
export function createPreparedEvent(
    owner: IEventSequence,
    eventConstructor: Constructor<object>,
    captured: string,
    audience: readonly NamedTag[],
    eventType: EventType,
    content: string,
    subject: string | undefined,
    tags: readonly string[]
): PreparedEvent {
    const detachedType = Object.freeze(new EventType(
        Object.freeze(new EventTypeId(eventType.id.value)),
        Object.freeze(new EventTypeGeneration(eventType.generation.value)),
        eventType.tombstone));
    return new PreparedEvent(creationToken, owner, eventConstructor, captured, Object.freeze([...audience]), detachedType, content, subject, Object.freeze([...tags]));
}

/** Gets the sequence that prepared the event. */
export function preparedEventOwner(prepared: PreparedEvent): IEventSequence | undefined {
    return internals.get(prepared)?.owner;
}

/** Gets the constructor of the event that was prepared, without rehydrating it. */
export function preparedEventType(prepared: PreparedEvent): Constructor<object> {
    return internals.get(prepared)!.constructor;
}

/** Gets the audience tags read from the event's audience properties when it was prepared. */
export function preparedEventAudience(prepared: PreparedEvent): readonly NamedTag[] {
    return internals.get(prepared)!.audience;
}

/** Rehydrates a fresh event instance from the content captured by prepare, for routing, concurrency scopes and notifications; never for serialization. */
export function preparedEventSource(prepared: PreparedEvent): object {
    const { constructor, captured } = internals.get(prepared)!;
    return JsonSerializer.deserialize(constructor, captured);
}
