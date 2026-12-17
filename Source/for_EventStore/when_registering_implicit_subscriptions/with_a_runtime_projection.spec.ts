// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { afterEach, describe, expect, it } from 'vitest';
import { eventStore, eventType, type IProjectionBuilderFor } from '../../index.js';
import { an_event_store, ExternalEvent, SecondEvent } from './given/an_event_store.js';

@eventType('runtime-event')
@eventStore('other')
class RuntimeEvent {}

@eventType('third-event')
@eventStore('third')
class ThirdEvent {}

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

    async function registered() {
        context = an_event_store(undefined, { eventTypes: [ExternalEvent, SecondEvent, RuntimeEvent, ThirdEvent, LocalEvent] });
        await context.store.registerArtifacts();
        context.add.mockClear();
        context.registerProjection.mockClear();
    }

    const registerAtRuntime = (define: (builder: IProjectionBuilderFor<RuntimeModel>) => void) =>
        context.store.projections.registerFor(RuntimeModel, define);

    it('should send the source store subscription with every needed event type before registering it', async () => {
        await registered();
        await registerAtRuntime(builder => builder.from(RuntimeEvent));

        expect(context.add.mock.calls).toEqual([subscriptionTo('other', 'external-event', 'runtime-event')]);
        expect(context.registerProjection).toHaveBeenCalledWith(expect.objectContaining({
            Projections: [expect.objectContaining({ Identifier: 'runtime-model', EventSequenceId: 'inbox-other' })]
        }), expect.anything());
        expect(context.add.mock.invocationCallOrder[0]).toBeLessThan(context.registerProjection.mock.invocationCallOrder[0]);
    });

    it('should not register it until the kernel acknowledges the subscription', async () => {
        await registered();
        let acknowledge!: () => void;
        context.add.mockImplementationOnce(() => new Promise(resolve => { acknowledge = () => resolve({}); }));
        const registering = registerAtRuntime(builder => builder.from(RuntimeEvent));
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(context.registerProjection).not.toHaveBeenCalled();
        acknowledge();
        await registering;
        expect(context.registerProjection).toHaveBeenCalled();
    });

    it('should keep its event types when artifacts are registered again', async () => {
        await registered();
        await registerAtRuntime(builder => builder.from(RuntimeEvent));
        context.add.mockClear();
        await context.store.registerArtifacts('session-lost');

        expect(context.add.mock.calls).toEqual([subscriptionTo('other', 'external-event', 'runtime-event')]);
    });

    it('should send the subscription even when its event types are already covered, since the kernel may have lost it', async () => {
        await registered();
        await registerAtRuntime(builder => builder.from(ExternalEvent));

        expect(context.add.mock.calls).toEqual([subscriptionTo('other', 'external-event')]);
        expect(context.registerProjection).toHaveBeenCalled();
    });

    it('should not subscribe for a projection on local events', async () => {
        await registered();
        await registerAtRuntime(builder => builder.from(LocalEvent));

        expect(context.add).not.toHaveBeenCalled();
        expect(context.registerProjection).toHaveBeenCalledWith(expect.objectContaining({
            Projections: [expect.objectContaining({ Identifier: 'runtime-model', EventSequenceId: 'event-log' })]
        }), expect.anything());
    });

    describe('and the kernel rejects the projection', () => {
        it('should restore the subscription without its event types, also on the next registration', async () => {
            await registered();
            context.registerProjection.mockRejectedValue(new Error('rejected'));
            await expect(registerAtRuntime(builder => builder.from(RuntimeEvent))).rejects.toThrow();
            expect(context.add.mock.calls.at(-1)).toEqual(subscriptionTo('other', 'external-event'));

            context.registerProjection.mockResolvedValue({});
            context.add.mockClear();
            await context.store.registerArtifacts('session-lost');
            expect(context.add.mock.calls).toEqual([subscriptionTo('other', 'external-event')]);
        });

        it('should remove a subscription only it needed when the store had none before', async () => {
            await registered();
            context.registerProjection.mockRejectedValue(new Error('rejected'));
            await expect(registerAtRuntime(builder => builder.from(ThirdEvent))).rejects.toThrow();

            expect(context.add.mock.calls).toEqual([subscriptionTo('third', 'third-event')]);
            expect(context.remove.mock.calls).toEqual([[{ TargetEventStore: 'store', SubscriptionIds: ['third'] }]]);
            expect(context.subscriptions.has('third')).toBe(false);
        });

        it('should put back the subscription its send replaced instead of removing it', async () => {
            await registered();
            context.subscriptions.set('third', { Identifier: 'third', SourceEventStore: 'third', EventTypes: [subscribedEvent('earlier-event')] });
            context.registerProjection.mockRejectedValue(new Error('rejected'));
            await expect(registerAtRuntime(builder => builder.from(ThirdEvent))).rejects.toThrow();

            expect(context.add.mock.calls).toEqual([subscriptionTo('third', 'third-event'), subscriptionTo('third', 'earlier-event')]);
            expect(context.remove).not.toHaveBeenCalled();
        });
    });

    describe('and the kernel rejects the subscription', () => {
        it('should not register the projection or change any subscription again', async () => {
            await registered();
            context.add.mockRejectedValueOnce(new Error('rejected'));
            await expect(registerAtRuntime(builder => builder.from(RuntimeEvent))).rejects.toThrow();

            expect(context.registerProjection).not.toHaveBeenCalled();
            expect(context.add).toHaveBeenCalledTimes(1);
            expect(context.remove).not.toHaveBeenCalled();
        });
    });
});
