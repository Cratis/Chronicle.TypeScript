// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { eventStore, eventType, observes, reactor, type IClientArtifactsProvider } from '../../index.js';
import { ReactorRegistrationKind } from '../ReactorRegistrationKind.js';
import { prepareReactor, reactorSubscriptionMessage } from '../prepareReactor.js';

chai.should();

@eventType('external-event')
@eventStore('other')
class ExternalEvent {}

@reactor('external-reactor')
class ExternalReactor {
    @observes(ExternalEvent)
    onBatch() {}
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [ExternalEvent], reactors: [ExternalReactor], reducers: [], readModels: [],
    projections: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe('when preparing a batch reactor that handles external events', () => {
    let message: ReturnType<typeof reactorSubscriptionMessage>;
    beforeEach(() => {
        const subscription = prepareReactor(
            { id: 'external-reactor', kind: ReactorRegistrationKind.Discovered, type: ExternalReactor }, artifacts, 'store');
        message = reactorSubscriptionMessage(subscription, { connectionId: 'connection', eventStore: 'store', namespace: 'Default' });
    });

    it('should observe the external store inbox', () => {
        message.Content!.Value0!.Reactor!.EventSequenceId!.should.equal('inbox-other');
    });
});
