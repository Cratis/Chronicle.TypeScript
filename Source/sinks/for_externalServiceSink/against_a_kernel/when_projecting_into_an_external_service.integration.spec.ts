// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import type { ChronicleConnection } from '../../../connection/index.js';
import { eventType } from '../../../events/index.js';
import type { IEventStore } from '../../../IEventStore.js';
import { fromEvent, removedWith } from '../../../projections/modelBound/index.js';
import { readModel } from '../../../readModels/index.js';
import { externalServiceSink } from '../../index.js';
import { ExternalServiceReceiver } from './given/ExternalServiceReceiver.fixture.js';

chai.should();

// Runs against a real Chronicle kernel with external service sinks, and only when CHRONICLE_INTEGRATION_EXTERNAL_SERVICE_SINKS
// is set. Chronicle 19.280.0 to 19.280.3 refuse every read model stored in an external service at registration, with the
// misleading "Access to the System event store requires administrator privileges": the kernel's read-admission check
// (ReadModelSinkProvenance.EnsureReadable) treats the ExternalService sink as one that refuses public reads. Until a kernel
// release fixes that, these specifications cannot pass there and would fail the integration job, so they stay opt-in.
// The kernel must reach this process over HTTP; see ExternalServiceReceiver for the address it uses.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = connectionString !== undefined && process.env.CHRONICLE_INTEGRATION_EXTERNAL_SERVICE_SINKS !== undefined;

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

async function eventually<T>(read: () => Promise<T>, accept: (value: T) => boolean, timeoutMs = 30_000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    let value = await read();
    while (!accept(value)) {
        if (Date.now() > deadline) throw new Error('Timed out waiting for the kernel');
        await new Promise(resolve => setTimeout(resolve, 100));
        value = await read();
    }
    return value;
}

describe.skipIf(!enabled)('when projecting into an external service against a kernel', () => {
    const storeName = `ExternalSink${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const key = randomUUID();
    const receiver = new ExternalServiceReceiver();
    let client: ChronicleClient;
    let store: IEventStore;
    let observerId: string;
    let putsAfterRegistration: number;
    let putsAfterRename: number;
    let isReplayable: boolean;

    async function append(event: object): Promise<void> {
        const result = await store.eventLog.append(key, event);
        result.isSuccess.should.be.true;
        const completion = await result.waitForCompletion(20_000);
        completion.isSuccess.should.equal(true, `Observer completion failed: ${JSON.stringify(completion.failedPartitions)}`);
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

        await append(Object.assign(new CustomerRegistered(), { name: 'Ada' }));
        putsAfterRegistration = receiver.requestsWith('PUT').length;

        await append(Object.assign(new CustomerRenamed(), { name: 'Ada Lovelace' }));
        putsAfterRename = receiver.requestsWith('PUT').length;

        const connection = (store as unknown as { _connection: ChronicleConnection })._connection;
        const response = await connection.observers.getObservers({ EventStore: storeName, Namespace: 'Default' });
        const projection = (response.items ?? []).find(_ => _.Id.toLowerCase().includes('customer'))!;
        observerId = projection.Id;
        isReplayable = projection.IsReplayable;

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
    it('should upsert the changed state', () => putsAfterRename.should.equal(putsAfterRegistration + 1));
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
