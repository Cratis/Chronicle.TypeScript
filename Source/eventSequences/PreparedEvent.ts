// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventType } from '../events/EventType.js';
import type { IEventSequence } from './IEventSequence.js';

/** What a prepared event keeps for the sequence that prepared it; never exposed to callers. */
interface PreparedEventInternals {
    readonly owner: IEventSequence;
    readonly event: object;
}

const internals = new WeakMap<PreparedEvent, PreparedEventInternals>();

/**
 * An immutable snapshot of an event's serialized content, bound to the event sequence that prepared it.
 * @remarks
 * Create it with {@link IEventSequence.prepare} and reuse it for {@link IEventSequence.appendPrepared} and
 * {@link IEventSequence.verifyContent}. Enrichment providers run only during preparation. The snapshot
 * holds the event's plaintext content; keep it only as long as needed to resolve the append outcome.
 */
export class PreparedEvent {
    /** @internal Create through {@link IEventSequence.prepare}. */
    constructor(
        owner: IEventSequence,
        event: object,
        readonly eventType: EventType,
        readonly content: string,
        readonly subject: string | undefined,
        readonly tags: readonly string[]
    ) {
        internals.set(this, { owner, event });
        Object.freeze(tags);
        Object.freeze(this);
    }
}

/** Gets the sequence that prepared the event. */
export function preparedEventOwner(prepared: PreparedEvent): IEventSequence | undefined {
    return internals.get(prepared)?.owner;
}

/** Gets the original event, kept only for append notifications and never for serialization. */
export function preparedEventSource(prepared: PreparedEvent): object {
    return internals.get(prepared)!.event;
}
