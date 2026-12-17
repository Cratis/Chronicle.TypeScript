// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType, EventTypeId, handles, reactor, reducer, type IClientArtifactsProvider } from '../../index.js';
import { resolveImplicitSubscriptions } from '../resolveImplicitSubscriptions.js';

chai.should();

@eventType('z-event')
@eventStore('other')
class LastEvent {}

@eventType('a-event')
@eventStore('other')
class FirstEvent {}

class State {}

@reactor('external-reactor')
class ExternalReactor {
    @handles(LastEvent)
    onLast() {}
}

@reducer('external-reducer', undefined, State)
class ExternalReducer {
    @handles(LastEvent)
    onLast() { return new State(); }

    @handles(FirstEvent)
    onFirst() { return new State(); }
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [LastEvent, FirstEvent], reactors: [ExternalReactor], reducers: [ExternalReducer], readModels: [State],
    projections: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe('when a reactor and a reducer handle events from the same external store', () => {
    let subscriptions: ReturnType<typeof resolveImplicitSubscriptions>;
    beforeEach(() => { subscriptions = resolveImplicitSubscriptions(artifacts, 'store'); });

    it('should combine their event types into one subscription sorted by event type id', () => {
        subscriptions.should.deep.equal([{ sourceEventStore: 'other', eventTypes: [new EventTypeId('a-event'), new EventTypeId('z-event')] }]);
    });
});
