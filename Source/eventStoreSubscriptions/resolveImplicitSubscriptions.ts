// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ProjectionDefinition } from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import type { IClientArtifactsProvider } from '../artifacts/IClientArtifactsProvider.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { EventTypeId } from '../events/EventTypeId.js';
import { getEventTypeFor } from '../events/eventTypeDecorator.js';
import { projectionSubscriptionEventTypes } from '../projections/projectionSubscriptionEventTypes.js';
import { getReactorMetadata } from '../reactors/reactor.js';
import { handledEventTypeIds } from '../reactors/reactorEventSequence.js';
import { getReducerMetadata } from '../reducers/reducer.js';
import { ReducerEventDispatcher } from '../reducers/ReducerEventDispatcher.js';
import { handledEventTypes, resolveObserverEventSequence, sourceStoreOf } from './resolveObserverEventSequence.js';

/** Plans external subscriptions for observers and projections, unifying interests by source store and event type id. */
export function resolveImplicitSubscriptions(artifacts: IClientArtifactsProvider, currentStore: string, projections: readonly ProjectionDefinition[] = []):
    readonly { sourceEventStore: string; eventTypes: readonly EventTypeId[] }[] {
    const { eventTypes } = artifacts;
    const subscriptions = new Map<string, Set<string>>();

    function add(source: string, ids: Iterable<string>): void {
        let types = subscriptions.get(source);
        if (!types) subscriptions.set(source, types = new Set());
        for (const id of ids) types.add(id);
    }

    function collect(observer: Constructor, explicitSequence: string | undefined, handledIds: () => readonly string[]): void {
        if (explicitSequence !== undefined) {
            // Validate conflicts even though observers with an explicit sequence do not subscribe implicitly.
            resolveObserverEventSequence(observer, explicitSequence, [], eventTypes, currentStore);
            return;
        }
        const handled = handledIds();
        const source = sourceStoreOf(observer, handled, eventTypes);
        if (source === undefined || source === currentStore) return;

        add(source, handledEventTypes(handled, eventTypes).map(type => getEventTypeFor(type).id.value));
    }

    for (const reactor of artifacts.reactors) {
        collect(reactor, getReactorMetadata(reactor)?.eventSequenceId, () => handledEventTypeIds(reactor, eventTypes));
    }
    for (const reducer of artifacts.reducers) {
        collect(reducer, getReducerMetadata(reducer)?.eventSequenceId,
            () => new ReducerEventDispatcher(reducer, eventTypes).eventTypes.map(event => event.id));
    }

    for (const definition of projections) {
        if (definition.EventSequenceId.startsWith(EventSequenceId.inboxPrefix)) {
            add(definition.EventSequenceId.slice(EventSequenceId.inboxPrefix.length), projectionSubscriptionEventTypes(definition));
        }
    }

    return [...subscriptions.keys()].sort().map(sourceEventStore => ({
        sourceEventStore,
        eventTypes: [...subscriptions.get(sourceEventStore)!].sort().map(id => new EventTypeId(id))
    }));
}
