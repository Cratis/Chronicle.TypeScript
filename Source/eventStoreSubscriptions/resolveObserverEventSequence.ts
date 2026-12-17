// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { getEventStoreFor } from '../events/eventStoreDecorator.js';
import { EventStoreCannotBeCombinedWithExplicitEventSequence } from '../events/EventStoreCannotBeCombinedWithExplicitEventSequence.js';
import { getEventTypeMetadata } from '../events/eventTypeDecorator.js';
import { MultipleEventStoresDefined } from '../events/MultipleEventStoresDefined.js';

/** Resolves the registered constructors for the event type ids handled by an observer. */
export function handledEventTypes(handled: readonly string[], eventTypes: readonly Constructor[]): Constructor[] {
    const ids = new Set(handled);
    return eventTypes.filter(type => {
        const id = getEventTypeMetadata(type)?.eventType.id.value;
        return id !== undefined && ids.has(id);
    });
}

/** Resolves the observer's declared source store or infers it from the handled event types. */
export function sourceStoreOf(observer: Function, handled: readonly string[], eventTypes: readonly Constructor[]): string | undefined {
    const declaredStore = getEventStoreFor(observer);
    if (declaredStore !== undefined) return declaredStore;

    return inferSourceStore(observer.name, handledEventTypes(handled, eventTypes));
}

/** Infers the single declared store from event types, disregarding types without a store. */
export function inferSourceStore(observerName: string, eventTypes: readonly Function[]): string | undefined {
    const stores = new Set<string>();
    for (const type of eventTypes) {
        const store = getEventStoreFor(type);
        if (store !== undefined) stores.add(store);
    }
    if (stores.size > 1) throw new MultipleEventStoresDefined(observerName, [...stores].sort());
    return stores.values().next().value;
}

/** Resolves the sequence a discovered observer reads, honoring explicit sequences before inference. */
export function resolveObserverEventSequence(observer: Function, explicitSequence: string | undefined,
    handled: readonly string[], eventTypes: readonly Constructor[], currentStore: string): string {
    if (explicitSequence !== undefined) {
        const declaredStore = getEventStoreFor(observer);
        if (declaredStore !== undefined) {
            throw new EventStoreCannotBeCombinedWithExplicitEventSequence(observer.name, declaredStore, explicitSequence);
        }
        return explicitSequence;
    }

    return eventSequenceForStore(sourceStoreOf(observer, handled, eventTypes), currentStore);
}

/** Gets the event log or the inbox for a resolved source store. */
export function eventSequenceForStore(sourceStore: string | undefined, currentStore: string | undefined): string {
    return sourceStore === undefined || sourceStore === currentStore
        ? EventSequenceId.eventLog.value
        : EventSequenceId.inboxPrefix + sourceStore;
}
