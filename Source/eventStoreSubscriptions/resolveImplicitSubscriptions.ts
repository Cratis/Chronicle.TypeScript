// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { IClientArtifactsProvider } from '../artifacts/IClientArtifactsProvider.js';
import { getEventTypeFor } from '../events/eventTypeDecorator.js';
import { getReactorMetadata } from '../reactors/reactor.js';
import { handledEventTypeIds } from '../reactors/reactorEventSequence.js';
import { getReducerMetadata } from '../reducers/reducer.js';
import { ReducerEventDispatcher } from '../reducers/ReducerEventDispatcher.js';
import { handledEventTypes, resolveObserverEventSequence, sourceStoreOf } from './resolveObserverEventSequence.js';

/** Plans the external subscriptions needed by discovered reactors and reducers, without registering them. */
export function resolveImplicitSubscriptions(artifacts: IClientArtifactsProvider, currentStore: string):
    readonly { sourceEventStore: string; eventTypes: readonly Constructor[] }[] {
    const { eventTypes } = artifacts;
    const subscriptions = new Map<string, Set<Constructor>>();

    function collect(observer: Constructor, explicitSequence: string | undefined, handledIds: () => readonly string[]): void {
        if (explicitSequence !== undefined) {
            // Validate conflicts even though observers with an explicit sequence do not subscribe implicitly.
            resolveObserverEventSequence(observer, explicitSequence, [], eventTypes, currentStore);
            return;
        }
        const handled = handledIds();
        const source = sourceStoreOf(observer, handled, eventTypes);
        if (source === undefined || source === currentStore) return;

        for (const type of handledEventTypes(handled, eventTypes)) {
            let types = subscriptions.get(source);
            if (!types) subscriptions.set(source, types = new Set());
            types.add(type);
        }
    }

    for (const reactor of artifacts.reactors) {
        collect(reactor, getReactorMetadata(reactor)?.eventSequenceId, () => handledEventTypeIds(reactor, eventTypes));
    }
    for (const reducer of artifacts.reducers) {
        collect(reducer, getReducerMetadata(reducer)?.eventSequenceId,
            () => new ReducerEventDispatcher(reducer, eventTypes).eventTypes.map(event => event.id));
    }

    return [...subscriptions.keys()].sort().map(sourceEventStore => ({
        sourceEventStore,
        eventTypes: [...subscriptions.get(sourceEventStore)!]
            .map(type => ({ type, id: getEventTypeFor(type).id.value }))
            .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
            .map(({ type }) => type)
    }));
}
