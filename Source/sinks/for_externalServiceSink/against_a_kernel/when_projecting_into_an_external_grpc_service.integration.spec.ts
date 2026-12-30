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
import { ExternalGrpcServiceReceiver, customersDescriptorSet } from './given/ExternalGrpcServiceReceiver.fixture.js';

chai.should();

// Runs against a real Chronicle kernel with a descriptor set (19.281.0 or later).
// The kernel must reach this process over gRPC (h2c); see ExternalGrpcServiceReceiver for the address it uses.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = connectionString !== undefined || process.env.CI !== undefined;

@eventType()
class GrpcCustomerRegistered {
    @field(String) name = '';
}

@eventType()
class GrpcCustomerRenamed {
    @field(String) name = '';
}

@eventType()
class GrpcCustomerRemoved {}

@readModel()
@fromEvent(GrpcCustomerRegistered)
@fromEvent(GrpcCustomerRenamed)
@removedWith(GrpcCustomerRemoved)
@externalServiceSink('Customers', { upsert: 'PutCustomer', remove: 'DeleteCustomer', read: 'GetCustomer', replay: 'disallowed' })
class GrpcProjectedCustomer {
    @field(String) name = '';
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [GrpcCustomerRegistered, GrpcCustomerRenamed, GrpcCustomerRemoved],
    readModels: [GrpcProjectedCustomer],
    reactors: [], reducers: [], seeders: [], constraints: [], projections: [], webhooks: [],
    eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!enabled)('when projecting into an external gRPC service against a kernel', () => {
    const storeName = `ExternalGrpc${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const key = randomUUID();
    const receiver = new ExternalGrpcServiceReceiver();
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
                    .grpc(receiver.baseUrl)
                    .withGrpcDescriptorSet(customersDescriptorSet)
                    .allowWrites()
                    .grpcUpsert('PutCustomer', 'customers.Customers/Put', 'id', 'idempotent')
                    .grpcRemove('DeleteCustomer', 'customers.Customers/Delete', 'id', 'idempotent')
                    .grpcRead('GetCustomer', 'customers.Customers/Get', 'id')
            }]
        }));
        store = await client.getEventStore(storeName);
        const observer = await findObserver(store, storeName, 'customer');
        observerId = observer.id;
        isReplayable = observer.isReplayable;

        await append(Object.assign(new GrpcCustomerRegistered(), { name: 'Ada' }));
        putsAfterRegistration = receiver.callsTo('Put').length;

        // The same state again: the previous state is read back from the service and nothing is written.
        await append(Object.assign(new GrpcCustomerRenamed(), { name: 'Ada' }));
        putsAfterUnchanged = receiver.callsTo('Put').length;

        await append(Object.assign(new GrpcCustomerRenamed(), { name: 'Ada Lovelace' }));
        putsAfterRename = receiver.callsTo('Put').length;

        

        await append(Object.assign(new GrpcCustomerRemoved(), {}));
    });

    afterAll(async () => {
        try {
            await receiver.stop();
        } finally {
            client?.dispose();
        }
    });

    it('should upsert the instance when the first event is handled', () => putsAfterRegistration.should.be.greaterThan(0));
    it('should upsert with the key', () => receiver.callsTo('Put')[0].request.id.should.equal(key));
    it('should send the read model as the request', () => receiver.callsTo('Put')[0].request.name.should.equal('Ada'));
    it('should send an idempotency key as metadata', () => receiver.callsTo('Put')[0].metadata['idempotency-key'].should.not.be.empty);
    it('should send the correlation id as metadata', () => receiver.callsTo('Put')[0].metadata['x-correlation-id'].should.not.be.empty);
    it('should send a different idempotency key for each write', () =>
        receiver.callsTo('Put')[1].metadata['idempotency-key'].should.not.equal(receiver.callsTo('Put')[0].metadata['idempotency-key']));
    it('should read the previous state back from the service', () => receiver.callsTo('Get').length.should.be.greaterThan(0));
    it('should not write when the state is unchanged', () => putsAfterUnchanged.should.equal(putsAfterRegistration));
    it('should upsert the changed state', () => putsAfterRename.should.equal(putsAfterUnchanged + 1));
    it('should remove the instance with the remove operation', () => {
        receiver.callsTo('Delete').length.should.equal(1);
        receiver.callsTo('Delete')[0].request.id.should.equal(key);
    });
    it('should send an idempotency key with the removal', () => receiver.callsTo('Delete')[0].metadata['idempotency-key'].should.not.be.empty);
    it('should leave nothing in the service', () => receiver.instances.size.should.equal(0));
    it('should make the observer non-replayable when replay is disallowed', () => {
        observerId.should.not.be.empty;
        isReplayable.should.be.false;
    });
});
