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
import { readModel } from '../../../readModels/index.js';
import { reducer } from '../../../reducers/reducer.js';
import { externalServiceSink } from '../../index.js';
import { findObserver, waitForObserverToHandle } from './given/observerProgress.fixture.js';
import { ExternalServiceReceiver } from './given/ExternalServiceReceiver.fixture.js';

chai.should();

// Runs against a real Chronicle kernel (19.281.0 or later). The kernel must reach this process over HTTP; see ExternalServiceReceiver.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const enabled = connectionString !== undefined || process.env.CI !== undefined;

@eventType()
class AccountCredited {
    @field(Number) amount = 0;
}

@readModel()
@externalServiceSink('Accounts', { upsert: 'PutAccount', read: 'GetAccount', replay: 'disallowed' })
class Account {
    @field(Number) balance = 0;
}

@reducer('external-service-account', undefined, Account)
class AccountReducer {
    accountCredited(event: AccountCredited, state: Account | undefined) {
        return Object.assign(new Account(), { balance: (state?.balance ?? 0) + event.amount });
    }
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [AccountCredited],
    readModels: [Account],
    reactors: [], reducers: [AccountReducer], seeders: [], constraints: [], projections: [], webhooks: [],
    eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!enabled)('when reducing into an external service against a kernel', () => {
    const storeName = `ExternalReducer${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const key = randomUUID();
    const receiver = new ExternalServiceReceiver();
    let client: ChronicleClient;
    let store: IEventStore;
    let observerId: string;
    let isReplayable: boolean;

    async function credit(amount: number): Promise<void> {
        const result = await store.eventLog.append(key, Object.assign(new AccountCredited(), { amount }));
        result.isSuccess.should.be.true;
        const completion = await result.waitForCompletion(20_000);
        completion.isSuccess.should.equal(true, `Observer completion failed: ${JSON.stringify(completion.failedPartitions)}`);
        await waitForObserverToHandle(store, storeName, observerId, result.sequenceNumber.value);
    }

    beforeAll(async () => {
        await receiver.start();
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [],
            clientArtifactsProvider: artifacts,
            externalServices: [{
                name: 'Accounts',
                configure: builder => builder
                    .http(receiver.baseUrl)
                    .allowWrites()
                    .httpUpsert('PutAccount', 'PUT', '/accounts/{key}')
                    .httpRead('GetAccount', 'GET', '/accounts/{key}')
            }]
        }));
        store = await client.getEventStore(storeName);
        const observer = await findObserver(store, storeName, 'external-service-account');
        observerId = observer.id;
        isReplayable = observer.isReplayable;

        await credit(5);
        await credit(7);
        await credit(0);

    });

    afterAll(async () => {
        try {
            await receiver.stop();
        } finally {
            client?.dispose();
        }
    });

    it('should upsert on the route with the key', () => receiver.requestsWith('PUT')[0].path.should.equal(`/accounts/${key}`));
    it('should send the reduced state as the body', () => JSON.parse(receiver.requestsWith('PUT')[0].body).balance.should.equal(5));
    it('should send an idempotency key', () => receiver.requestsWith('PUT')[0].headers['idempotency-key']!.should.not.be.empty);
    it('should send the correlation id', () => receiver.requestsWith('PUT')[0].headers['x-correlation-id']!.should.not.be.empty);
    it('should reduce over the state read back from the service', () => JSON.parse(receiver.requestsWith('PUT')[1].body).balance.should.equal(12));
    it('should not write when the state is unchanged', () => receiver.requestsWith('PUT').length.should.equal(2));
    it('should leave the final state in the service', () => JSON.parse(receiver.instances.get(key)!).balance.should.equal(12));
    it('should make the observer non-replayable when replay is disallowed', () => isReplayable.should.be.false);
});
