// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import type { IExternalServiceBuilder } from '../../../externalServices/index.js';
import { eventType } from '../../../events/index.js';
import type { IEventStore } from '../../../IEventStore.js';
import { fromEvent } from '../../../projections/modelBound/index.js';
import { readModel } from '../../../readModels/index.js';
import { externalServiceSink } from '../../index.js';
import { findObserver, waitForObserverToHandle } from './given/observerProgress.fixture.js';
import { ExternalServiceReceiver } from './given/ExternalServiceReceiver.fixture.js';

chai.should();

// Runs against a real Chronicle kernel that knows per-operation idempotency (the release that carries the Idempotency
// field on external service operations and the derived replay policy; earlier kernels ignore the field and never refuse).
// The kernel must reach this process over HTTP; see ExternalServiceReceiver for the address it uses.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = connectionString !== undefined || process.env.CI !== undefined;

@eventType()
class ProfileCreated {
    @field(String) name = '';
}

@readModel()
@fromEvent(ProfileCreated)
@externalServiceSink('Profiles', { upsert: 'Post', read: 'Get', replay: 'allowed' })
class AllowedOverPostProfile {
    @field(String) name = '';
}

@readModel()
@fromEvent(ProfileCreated)
@externalServiceSink('Profiles', { upsert: 'Post', read: 'Get' })
class DerivedOverPostProfile {
    @field(String) name = '';
}

@readModel()
@fromEvent(ProfileCreated)
@externalServiceSink('Profiles', { upsert: 'Put', read: 'Get' })
class DerivedOverPutProfile {
    @field(String) name = '';
}

@readModel()
@fromEvent(ProfileCreated)
@externalServiceSink('Profiles', { upsert: 'Post', read: 'Get' })
class DerivedOverIdempotentPostProfile {
    @field(String) name = '';
}

function artifactsFor(model: Function): IClientArtifactsProvider {
    return {
        eventTypes: [ProfileCreated],
        readModels: [model],
        reactors: [], reducers: [], seeders: [], constraints: [], projections: [], webhooks: [],
        eventTypeMigrations: [], globalForHandlers: []
    };
}

/** Opens an event store with the Profiles service declared, holding one read model stored in it. */
async function open(model: Function, receiver: ExternalServiceReceiver, configure: (builder: IExternalServiceBuilder) => IExternalServiceBuilder): Promise<{ client: ChronicleClient; storeName: string; store: Promise<IEventStore> }> {
    const storeName = `Idempotency${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
        discoveryPatterns: [],
        clientArtifactsProvider: artifactsFor(model),
        externalServices: [{ name: 'Profiles', configure: builder => configure(builder.http(receiver.baseUrl).allowWrites().httpGetRead('Get', '/profiles/{key}')) }]
    }));
    return { client, storeName, store: client.getEventStore(storeName) };
}

describe.skipIf(!enabled)('when declaring idempotency against a kernel', () => {
    const receiver = new ExternalServiceReceiver();
    const clients: ChronicleClient[] = [];

    beforeAll(async () => receiver.start());
    afterAll(async () => {
        try {
            await receiver.stop();
        } finally {
            clients.forEach(_ => _.dispose());
        }
    });

    async function isReplayable(model: Function, configure: (builder: IExternalServiceBuilder) => IExternalServiceBuilder, fragment: string): Promise<boolean> {
        const { client, storeName, store } = await open(model, receiver, configure);
        clients.push(client);
        const opened = await store;
        const observer = await findObserver(opened, storeName, fragment);
        const result = await opened.eventLog.append(randomUUID(), Object.assign(new ProfileCreated(), { name: 'Ada' }));
        await waitForObserverToHandle(opened, storeName, observer.id, result.sequenceNumber.value);
        return observer.isReplayable;
    }

    describe('replay allowed over an upsert that is not idempotent', () => {
        let refusal = '';
        let sent = 0;

        beforeAll(async () => {
            const { client, store } = await open(AllowedOverPostProfile, receiver, builder => builder.httpPostUpsert('Post', '/profiles/{key}'));
            clients.push(client);
            await store.then(() => undefined, (error: Error) => { refusal = error.message; });
            sent = receiver.requests.length;
        });

        it('should refuse the registration', () => refusal.should.contain('is not idempotent'));
        it('should name the operation', () => refusal.should.contain("'Post'"));
        it('should say how to fix it', () => refusal.should.contain('declare replay none'));
        it('should not have called the service', () => sent.should.equal(0));
    });

    it('should make the observer non-replayable when replay is not stated over a POST upsert', async () =>
        (await isReplayable(DerivedOverPostProfile, builder => builder.httpPostUpsert('Post', '/profiles/{key}'), 'derivedoverpostprofile')).should.be.false);

    it('should keep the observer replayable when replay is not stated over a PUT upsert', async () =>
        (await isReplayable(DerivedOverPutProfile, builder => builder.httpPutUpsert('Put', '/profiles/{key}'), 'derivedoverputprofile')).should.be.true);

    it('should keep the observer replayable when a POST upsert is stated idempotent', async () =>
        (await isReplayable(DerivedOverIdempotentPostProfile, builder => builder.httpPostUpsert('Post', '/profiles/{key}', operation => operation.idempotent()), 'derivedoveridempotentpostprofile')).should.be.true);
});
