// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType, handles, reactor, type IClientArtifactsProvider } from '../../index.js';
import { resolveImplicitSubscriptions } from '../resolveImplicitSubscriptions.js';

chai.should();

@eventType('local-event')
@eventStore('store')
class LocalEvent {}

@reactor('local-reactor')
class LocalReactor {
    @handles(LocalEvent)
    onLocal() {}
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [LocalEvent], reactors: [LocalReactor], reducers: [], readModels: [],
    projections: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe('when an observer handles only events from the current store', () => {
    let subscriptions: ReturnType<typeof resolveImplicitSubscriptions>;
    beforeEach(() => { subscriptions = resolveImplicitSubscriptions(artifacts, 'store'); });

    it('should not subscribe the store to itself', () => {
        subscriptions.should.be.empty;
    });
});
