// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType, handles, reactor, type IClientArtifactsProvider } from '../../index.js';
import { resolveImplicitSubscriptions } from '../resolveImplicitSubscriptions.js';

chai.should();

@eventType('external-event')
@eventStore('other')
class ExternalEvent {}

@reactor('external-reactor', 'explicit')
class ExternalReactor {
    @handles(ExternalEvent)
    onExternal() {}
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [ExternalEvent], reactors: [ExternalReactor], reducers: [], readModels: [],
    projections: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe('when an observer of external events declares an explicit sequence', () => {
    let subscriptions: ReturnType<typeof resolveImplicitSubscriptions>;
    beforeEach(() => { subscriptions = resolveImplicitSubscriptions(artifacts, 'store'); });

    it('should not create an implicit subscription', () => {
        subscriptions.should.be.empty;
    });
});
