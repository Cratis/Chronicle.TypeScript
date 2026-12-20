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

/** An external subscription to plan: the source store and the event types read from its inbox. */
export type ImplicitSubscription = { readonly sourceEventStore: string; readonly eventTypes: readonly EventTypeId[] };

type Interests = Map<string, Set<string>>;

function addInterests(subscriptions: Interests, source: string, ids: Iterable<string>): void {
    let types = subscriptions.get(source);
    if (!types) subscriptions.set(source, types = new Set());
    for (const id of ids) types.add(id);
}

function addProjectionInterests(subscriptions: Interests, projections: readonly ProjectionDefinition[]): void {
    for (const definition of projections) {
        if (definition.EventSequenceId.startsWith(EventSequenceId.inboxPrefix)) {
            addInterests(subscriptions, definition.EventSequenceId.slice(EventSequenceId.inboxPrefix.length), projectionSubscriptionEventTypes(definition));
        }
    }
}

function toSubscriptions(subscriptions: Interests): readonly ImplicitSubscription[] {
    return [...subscriptions.keys()].sort().map(sourceEventStore => ({
        sourceEventStore,
        eventTypes: [...subscriptions.get(sourceEventStore)!].sort().map(id => new EventTypeId(id))
    }));
}

/** Plans external subscriptions for projections alone, such as those registered at runtime. */
export function resolveProjectionSubscriptions(projections: readonly ProjectionDefinition[]): readonly ImplicitSubscription[] {
    const subscriptions: Interests = new Map();
    addProjectionInterests(subscriptions, projections);
    return toSubscriptions(subscriptions);
}

/** Plans external subscriptions for observers and projections, unifying interests by source store and event type id. */
export function resolveImplicitSubscriptions(artifacts: Pick<IClientArtifactsProvider, 'eventTypes' | 'reactors' | 'reducers'>, currentStore: string, projections: readonly ProjectionDefinition[] = []):
    readonly ImplicitSubscription[] {
    const { eventTypes } = artifacts;
    const subscriptions: Interests = new Map();
    const add = (source: string, ids: Iterable<string>) => addInterests(subscriptions, source, ids);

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

    addProjectionInterests(subscriptions, projections);
    return toSubscriptions(subscriptions);
}
