// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { resolveObserverEventSequence } from '../eventStoreSubscriptions/resolveObserverEventSequence.js';
import { getReducerMetadata } from './reducer.js';
import { ReducerEventDispatcher } from './ReducerEventDispatcher.js';

/** Resolves the event sequence used by a discovered reducer with known handled event ids. */
export function reducerEventSequenceFor(type: Constructor, handledIds: readonly string[],
    eventTypes: readonly Constructor[], currentStore: string): string {
    return resolveObserverEventSequence(type, getReducerMetadata(type)?.eventSequenceId, handledIds, eventTypes, currentStore);
}

/** Resolves a reducer's event sequence when no dispatcher has been built. */
export function reducerTargetEventSequenceFor(type: Constructor, eventTypes: readonly Constructor[], currentStore: string): string {
    const explicitSequence = getReducerMetadata(type)?.eventSequenceId;
    const handled = explicitSequence === undefined
        ? new ReducerEventDispatcher(type, eventTypes).eventTypes.map(event => event.id)
        : [];
    return reducerEventSequenceFor(type, handled, eventTypes, currentStore);
}
