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
import { fromEvent, removedWith } from '../../../projections/modelBound/index.js';
import { readModel } from '../../../readModels/index.js';
import { externalServiceSink } from '../../index.js';
import { findObserver, waitForObserverToHandle } from './given/observerProgress.fixture.js';
import { ExternalServiceReceiver } from './given/ExternalServiceReceiver.fixture.js';

chai.should();

// Runs against a real Chronicle kernel (19.281.0 or later; earlier ones refuse external service read models at registration).
// The kernel must reach this process over HTTP; see ExternalServiceReceiver for the address it uses.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = connectionString !== undefined || process.env.CI !== undefined;

@eventType()
class CustomerRegistered {
    @field(String) name = '';
}

@eventType()
class CustomerRenamed {
    @field(String) name = '';
}

@eventType()
class CustomerRemoved {}

@readModel()
@fromEvent(CustomerRegistered)
@fromEvent(CustomerRenamed)
@removedWith(CustomerRemoved)
@externalServiceSink('Customers', { upsert: 'PutCustomer', remove: 'DeleteCustomer', read: 'GetCustomer', replay: 'disallowed' })
class ProjectedCustomer {
    @field(String) name = '';
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [CustomerRegistered, CustomerRenamed, CustomerRemoved],
    readModels: [ProjectedCustomer],
    reactors: [], reducers: [], seeders: [], constraints: [], projections: [], webhooks: [],
    eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!enabled)('when projecting into an external service against a kernel', () => {
    const storeName = `ExternalSink${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const key = randomUUID();
    const receiver = new ExternalServiceReceiver();
    let client: ChronicleClient;
    let store: IEventStore;
    let observerId: string;
    let putsAfterRegistration: number;
    let putsAfterUnchanged: number;
    let putsAfterRename: number;
    let isReplayable: boolean;

    async function append(event: object): Promise<void> {
        const result = await store.eventLog.append(key, event);
        result.isSuccess.should.be.true;
        const completion = await result.waitForCompletion(20_000);
        completion.isSuccess.should.equal(true, `Observer completion failed: ${JSON.stringify(completion.failedPartitions)}`);
        await waitForObserverToHandle(store, storeName, observerId, result.sequenceNumber.value);
    }

    beforeAll(async () => {
        await receiver.start();
        // The service must exist before the read model stored in it is registered, which happens as the store opens.
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [],
            clientArtifactsProvider: artifacts,
            externalServices: [{
                name: 'Customers',
                configure: builder => builder
                    .http(receiver.baseUrl)
                    .allowWrites()
                    .httpUpsert('PutCustomer', 'PUT', '/customers/{key}')
                    .httpRemove('DeleteCustomer', 'DELETE', '/customers/{key}')
                    .httpRead('GetCustomer', 'GET', '/customers/{key}')
            }]
        }));
        store = await client.getEventStore(storeName);
        const observer = await findObserver(store, storeName, 'customer');
        observerId = observer.id;
        isReplayable = observer.isReplayable;

        await append(Object.assign(new CustomerRegistered(), { name: 'Ada' }));
        putsAfterRegistration = receiver.requestsWith('PUT').length;

        // The same state again: the previous state is read back from the service and nothing is written.
        await append(Object.assign(new CustomerRenamed(), { name: 'Ada' }));
        putsAfterUnchanged = receiver.requestsWith('PUT').length;

        await append(Object.assign(new CustomerRenamed(), { name: 'Ada Lovelace' }));
        putsAfterRename = receiver.requestsWith('PUT').length;

        

        await append(Object.assign(new CustomerRemoved(), {}));
    });

    afterAll(async () => {
        try {
            await receiver.stop();
        } finally {
            client?.dispose();
        }
    });

    it('should upsert the instance when the first event is handled', () => putsAfterRegistration.should.be.greaterThan(0));
    it('should upsert on the route with the key', () => receiver.requestsWith('PUT')[0].path.should.equal(`/customers/${key}`));
    it('should send the read model as the body', () => JSON.parse(receiver.requestsWith('PUT')[0].body).name.should.equal('Ada'));
    it('should send an idempotency key', () => receiver.requestsWith('PUT')[0].headers['idempotency-key']!.should.not.be.empty);
    it('should send the correlation id', () => receiver.requestsWith('PUT')[0].headers['x-correlation-id']!.should.not.be.empty);
    it('should send a different idempotency key for each write', () =>
        receiver.requestsWith('PUT')[1].headers['idempotency-key']!.should.not.equal(receiver.requestsWith('PUT')[0].headers['idempotency-key']));
    it('should read the previous state back from the service', () => receiver.requestsWith('GET').length.should.be.greaterThan(0));
    it('should not write when the state is unchanged', () => putsAfterUnchanged.should.equal(putsAfterRegistration));
    it('should upsert the changed state', () => putsAfterRename.should.equal(putsAfterUnchanged + 1));
    it('should remove the instance with the remove operation', () => {
        const removals = receiver.requestsWith('DELETE');
        removals.length.should.equal(1);
        removals[0].path.should.equal(`/customers/${key}`);
    });
    it('should send an idempotency key with the removal', () => receiver.requestsWith('DELETE')[0].headers['idempotency-key']!.should.not.be.empty);
    it('should leave nothing in the service', () => receiver.instances.size.should.equal(0));
    it('should make the observer non-replayable when replay is disallowed', () => {
        observerId.should.not.be.empty;
        isReplayable.should.be.false;
    });
});
