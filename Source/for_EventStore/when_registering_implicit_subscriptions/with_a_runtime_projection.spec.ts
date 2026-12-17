// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { afterEach, describe, expect, it } from 'vitest';
import { eventStore, eventType, type IProjectionBuilderFor } from '../../index.js';
import { an_event_store, ExternalEvent, SecondEvent } from './given/an_event_store.js';

@eventType('runtime-event')
@eventStore('other')
class RuntimeEvent {}

@eventType('local-event')
class LocalEvent {}

class RuntimeModel {
    static readonly readModelId = 'runtime-model';
    @field(String) name = '';
}

function subscribedEvent(id: string) {
    return { Id: id, Generation: 1, Tombstone: false };
}

function subscriptionTo(source: string, ...eventTypes: string[]) {
    return [{ TargetEventStore: 'store', Subscriptions: [{ Identifier: source, SourceEventStore: source, EventTypes: eventTypes.map(id => subscribedEvent(id)) }] }];
}

describe('when registering a projection at runtime', () => {
    let context: ReturnType<typeof an_event_store>;
    afterEach(() => context.store.disposeObservations());

    async function registerAtRuntime(define: (builder: IProjectionBuilderFor<RuntimeModel>) => void) {
        context = an_event_store(undefined, { eventTypes: [ExternalEvent, SecondEvent, RuntimeEvent, LocalEvent] });
        await context.store.registerArtifacts();
        context.add.mockClear();
        context.registerProjection.mockClear();
        await context.store.projections.registerFor(RuntimeModel, define);
    }

    it('should extend the subscription to the source store with its event types before registering it', async () => {
        await registerAtRuntime(builder => builder.from(RuntimeEvent));

        expect(context.add.mock.calls).toEqual([subscriptionTo('other', 'external-event', 'runtime-event')]);
        expect(context.registerProjection).toHaveBeenCalledWith(expect.objectContaining({
            Projections: [expect.objectContaining({ Identifier: 'runtime-model', EventSequenceId: 'inbox-other' })]
        }), expect.anything());
        expect(context.add.mock.invocationCallOrder[0]).toBeLessThan(context.registerProjection.mock.invocationCallOrder[0]);
    });

    it('should keep the extended subscription when artifacts are registered again', async () => {
        await registerAtRuntime(builder => builder.from(RuntimeEvent));
        context.add.mockClear();
        await context.store.registerArtifacts('session-lost');

        expect(context.add.mock.calls).toEqual([subscriptionTo('other', 'external-event', 'runtime-event')]);
    });

    it('should not subscribe again when the source store subscription already carries its event types', async () => {
        await registerAtRuntime(builder => builder.from(ExternalEvent));

        expect(context.add).not.toHaveBeenCalled();
        expect(context.registerProjection).toHaveBeenCalled();
    });

    it('should not subscribe for a projection on local events', async () => {
        await registerAtRuntime(builder => builder.from(LocalEvent));

        expect(context.add).not.toHaveBeenCalled();
        expect(context.registerProjection).toHaveBeenCalledWith(expect.objectContaining({
            Projections: [expect.objectContaining({ Identifier: 'runtime-model', EventSequenceId: 'event-log' })]
        }), expect.anything());
    });
});
