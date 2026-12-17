// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { resolveObserverEventSequence } from '../eventStoreSubscriptions/resolveObserverEventSequence.js';
import { getReactorBatchMethods, getReactorEventTypes } from './ReactorDispatcher.js';
import { getReactorMetadata } from './reactor.js';

/** Gets the event type ids from both per-event and batch handlers of a discovered reactor. */
export function handledEventTypeIds(type: Constructor, eventTypes: readonly Constructor[]): string[] {
    const entries = getReactorEventTypes(type, eventTypes);
    const batchMethods = getReactorBatchMethods(type, eventTypes);
    return [...entries, ...batchMethods.flatMap(method => [...method.eventTypes.values()])].map(entry => entry.id);
}

/** Resolves the event sequence used by a discovered reactor. */
export function reactorEventSequenceFor(type: Constructor, eventTypes: readonly Constructor[], currentStore: string): string {
    const explicitSequence = getReactorMetadata(type)?.eventSequenceId;
    const handled = explicitSequence === undefined ? handledEventTypeIds(type, eventTypes) : [];
    return resolveObserverEventSequence(type, explicitSequence, handled, eventTypes, currentStore);
}
