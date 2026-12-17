// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, describe, expect, it } from 'vitest';
import {
    eventLog, eventSequence, eventStore, eventType, fromEvent, MultipleEventStoresDefined, projection,
    type IProjectionBuilderFor
} from '../../index.js';
import { an_event_store, ExternalEvent, SecondEvent, subscription } from './given/an_event_store.js';

@eventType('undeclared-store')
class UndeclaredStore {}

@fromEvent(ExternalEvent)
@fromEvent(UndeclaredStore)
class ModelBound {}

@projection('declarative')
class Declarative {
    define(builder: IProjectionBuilderFor<unknown>) { builder.from(ExternalEvent).from(UndeclaredStore); }
}

@fromEvent(ExternalEvent)
@fromEvent(SecondEvent)
class AmbiguousModelBound {}

@projection('ambiguous-declarative')
class AmbiguousDeclarative {
    define(builder: IProjectionBuilderFor<unknown>) { builder.from(ExternalEvent).from(SecondEvent); }
}

@eventLog
@fromEvent(ExternalEvent)
@fromEvent(SecondEvent)
class PinnedToLog {}

@eventSequence('custom-sequence')
@fromEvent(ExternalEvent)
@fromEvent(SecondEvent)
class PinnedToCustomSequence {}

@projection('pinned-in-builder')
class PinnedInBuilder {
    define(builder: IProjectionBuilderFor<unknown>) {
        builder.from(ExternalEvent).from(SecondEvent).fromEventSequence('event-log');
    }
}

@eventType('projection-event')
@eventStore('other')
class ProjectedEvent {}

@eventType('child-removed')
class ChildRemoved {}

@projection('with-child-removal')
class WithChildRemoval {
    define(builder: IProjectionBuilderFor<{ items: unknown[] }>) {
        builder.from(ProjectedEvent).children(model => model.items, child => child.removedWith(ChildRemoved));
    }
}

@fromEvent(SecondEvent)
class SecondStoreModel {}

@eventType('external-event', 2)
@eventStore('other')
class ExternalEventV2 {}

function subscribedEvent(id: string, generation = 1) {
    return { Id: id, Generation: generation, Tombstone: false };
}

describe('when registering projections that handle external events', () => {
    let context: ReturnType<typeof an_event_store>;
    afterEach(() => context.store.disposeObservations());

    it.each([
        { id: 'ModelBound', readModels: [ModelBound], projections: [] },
        { id: 'declarative', readModels: [], projections: [Declarative] }
    ])('should register and inspect $id on the inbox even with an event that declares no store', async ({ id, readModels, projections }) => {
        context = an_event_store(undefined, { eventTypes: [ExternalEvent, UndeclaredStore], reactors: [], readModels, projections });
        await context.store.projections.discover();
        await context.store.projections.getStateFor(id);
        await context.store.registerArtifacts();
        await context.store.projections.getStateFor(id);

        expect(context.registerProjection).toHaveBeenCalledWith(expect.objectContaining({
            Projections: [expect.objectContaining({ Identifier: id, EventSequenceId: 'inbox-other' })]
        }), expect.anything());
        expect(context.getObserverInformation.mock.calls).toEqual([
            [expect.objectContaining({ ObserverId: id, EventSequenceId: 'inbox-other' })],
            [expect.objectContaining({ ObserverId: id, EventSequenceId: 'inbox-other' })]
        ]);
    });

    it.each([
        { kind: 'model-bound', readModels: [AmbiguousModelBound], projections: [] },
        { kind: 'declarative', readModels: [], projections: [AmbiguousDeclarative] }
    ])('should reject an ambiguous $kind projection before registration', async ({ readModels, projections }) => {
        context = an_event_store(undefined, { reactors: [], readModels, projections });

        await expect(context.store.registerArtifacts()).rejects.toBeInstanceOf(MultipleEventStoresDefined);
        expect(context.registerEventTypes).not.toHaveBeenCalled();
        expect(context.add).not.toHaveBeenCalled();
    });

    it.each([
        { id: 'PinnedToLog', sequence: 'event-log', readModels: [PinnedToLog], projections: [] },
        { id: 'PinnedToCustomSequence', sequence: 'custom-sequence', readModels: [PinnedToCustomSequence], projections: [] },
        { id: 'pinned-in-builder', sequence: 'event-log', readModels: [], projections: [PinnedInBuilder] }
    ])('should honor the sequence explicitly set by $id without subscribing to the external event stores', async ({ id, sequence, readModels, projections }) => {
        context = an_event_store(undefined, { reactors: [], readModels, projections });
        await context.store.registerArtifacts();
        await context.store.projections.getStateFor(id);

        expect(context.add).not.toHaveBeenCalled();
        expect(context.registerProjection).toHaveBeenCalledWith(expect.objectContaining({
            Projections: [expect.objectContaining({ Identifier: id, EventSequenceId: sequence })]
        }), expect.anything());
        expect(context.getObserverInformation).toHaveBeenCalledWith(expect.objectContaining({ ObserverId: id, EventSequenceId: sequence }));
    });

    it('should add one subscription per store, including descendant events, before registering the projections', async () => {
        context = an_event_store(undefined, {
            eventTypes: [ExternalEvent, SecondEvent, ProjectedEvent, ChildRemoved, UndeclaredStore],
            readModels: [ModelBound, SecondStoreModel], projections: [WithChildRemoval]
        });
        await context.store.registerArtifacts();

        expect(context.add.mock.calls).toEqual([[{
            TargetEventStore: 'store',
            Subscriptions: [{ Identifier: 'other', SourceEventStore: 'other', EventTypes: [
                subscribedEvent('child-removed'), subscribedEvent('external-event'), subscribedEvent('projection-event'), subscribedEvent('undeclared-store')
            ] }]
        }], [{
            TargetEventStore: 'store',
            Subscriptions: [{ Identifier: 'second', SourceEventStore: 'second', EventTypes: [subscribedEvent('second-event')] }]
        }]]);
        expect(context.add.mock.invocationCallOrder[1]).toBeLessThan(context.registerProjection.mock.invocationCallOrder[0]);
    });

    it('should subscribe once per event identity using its latest registered generation', async () => {
        context = an_event_store(undefined, { eventTypes: [ExternalEventV2, ExternalEvent] });
        await context.store.registerArtifacts();

        expect(context.add.mock.calls).toEqual([[{
            ...subscription, Subscriptions: [{ ...subscription.Subscriptions[0], EventTypes: [subscribedEvent('external-event', 2)] }]
        }]]);
    });
});
