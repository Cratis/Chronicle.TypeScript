// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import { eventType } from '../../../events/index.js';
import type { IEventStore } from '../../../IEventStore.js';
import { fromEvent } from '../../../projections/modelBound/index.js';
import { readModel } from '../../../readModels/index.js';
import { externalServiceSink } from '../../index.js';
import { findObserver, waitForObserverToHandle } from './given/observerProgress.fixture.js';
import { ExternalServiceReceiver } from './given/ExternalServiceReceiver.fixture.js';

chai.should();

// Runs against a real Chronicle kernel with the write-only secret store (the release that carries the Secrets service and
// the HeaderSecrets / BodySecrets of an operation). The kernel must reach this process over HTTP; see ExternalServiceReceiver.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = connectionString !== undefined || process.env.CI !== undefined;

@eventType()
class AccountOpened {
    @field(String) name = '';
}

@readModel()
@fromEvent(AccountOpened)
@externalServiceSink('Accounts', { upsert: 'PutAccount', read: 'GetAccount', replay: 'disallowed' })
class Account {
    @field(String) name = '';
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [AccountOpened],
    readModels: [Account],
    reactors: [], reducers: [], seeders: [], constraints: [], projections: [], webhooks: [],
    eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!enabled)('when an operation uses stored secrets against a kernel', () => {
    const storeName = `Secrets${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const key = randomUUID();
    const apiKey = `api-key-${randomUUID()}`;
    const customerToken = `customer-token-${randomUUID()}`;
    const receiver = new ExternalServiceReceiver();
    let setup: ChronicleClient;
    let client: ChronicleClient;
    let store: IEventStore;
    let listed: string[];
    let missingRefusal = '';
    let removedAfter: boolean;

    beforeAll(async () => {
        await receiver.start();

        // The secrets must be stored before a service that names them is registered, and the event store must be there to hold them.
        setup = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [],
            clientArtifactsProvider: { eventTypes: [], readModels: [], reactors: [], reducers: [], seeders: [], constraints: [], projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: [] }
        }));
        const setupStore = await setup.getEventStore(storeName);
        await setupStore.secrets!.set('accounts-api-key', apiKey);
        await setupStore.secrets!.set(`customer-${key}-token`, customerToken, 'namespace');
        listed = (await setupStore.secrets!.list()).map(_ => `${_.scope}:${_.name}`);

        // A secret that is not stored is refused when the service is registered, naming it.
        await setupStore.externalServices
            .register('Missing', builder => builder.http(receiver.baseUrl).allowWrites()
                .httpPutUpsert('Put', '/accounts/{key}', operation => operation.withSecretHeader('X-Api-Key', 'not-stored-anywhere')))
            .then(() => undefined, (error: Error) => { missingRefusal = error.message; });

        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [],
            clientArtifactsProvider: artifacts,
            externalServices: [{
                name: 'Accounts',
                configure: builder => builder
                    .http(receiver.baseUrl)
                    .allowWrites()
                    .httpPutUpsert('PutAccount', '/accounts/{key}', operation => operation
                        .withSecretHeader('X-Api-Key', 'accounts-api-key')
                        .withSecretHeader('X-Customer-Token', 'customer-{key}-token'))
                    .httpGetRead('GetAccount', '/accounts/{key}')
            }]
        }));
        store = await client.getEventStore(storeName);
        const observer = await findObserver(store, storeName, 'account');
        const result = await store.eventLog.append(key, Object.assign(new AccountOpened(), { name: 'Ada' }));
        await waitForObserverToHandle(store, storeName, observer.id, result.sequenceNumber.value);
        await receiver.waitFor(requests => requests.some(_ => _.method === 'PUT'));

        removedAfter = await store.secrets!.remove('accounts-api-key');
    });

    afterAll(async () => {
        try {
            await receiver.stop();
        } finally {
            setup?.dispose();
            client?.dispose();
        }
    });

    it('should send the stored secret as the header', () => receiver.requestsWith('PUT')[0].headers['x-api-key']!.should.equal(apiKey));
    it('should resolve a secret named after the key of the instance', () => receiver.requestsWith('PUT')[0].headers['x-customer-token']!.should.equal(customerToken));
    it('should not put a secret value in the body', () => receiver.requestsWith('PUT')[0].body.should.not.contain(apiKey));
    it('should list the names with their scopes', () => {
        listed.should.include('eventStore:accounts-api-key');
        listed.should.include(`namespace:customer-${key}-token`);
    });
    it('should not list any value', () => JSON.stringify(listed).should.not.contain(apiKey));
    it('should refuse registering a service that names a secret that is not stored', () => {
        missingRefusal.should.contain('not-stored-anywhere');
    });
    it('should say the secret existed when removing it', () => removedAfter.should.be.true);
});
