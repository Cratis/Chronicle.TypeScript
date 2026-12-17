// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient, ChronicleOptions, EventSequenceNumber, eventType, fromEvent, setFrom,
    type IClientArtifactsProvider, type IUnitOfWork } from '../../../index.js';

chai.should();
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;

@eventType()
class ItemValueChanged { @field(Number) value = 0; }

@fromEvent(ItemValueChanged)
class ItemValue {
    @field(String) id = '';
    @setFrom(ItemValueChanged) @field(Number) value = 0;
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [ItemValueChanged], eventSources: [], readModels: [ItemValue], reactors: [], reducers: [],
    seeders: [], constraints: [], projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};
const change = (value: number) => Object.assign(new ItemValueChanged(), { value });

describe.skipIf(!connectionString && !process.env.CI)('when committing a stale decision read against a kernel', () => {
    const storeName = `DecisionUnit${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const key = randomUUID();
    let client: ChronicleClient;
    let stale: IUnitOfWork;
    let validateOnly: IUnitOfWork;
    let persistedValues: unknown[];

    beforeAll(async () => {
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, { discoveryPatterns: [], clientArtifactsProvider: artifacts }));
        const store = await client.getEventStore(storeName);
        await store.eventLog.append(key, change(1));

        stale = store.unitOfWorkManager.begin();
        await store.decisionReads!.get(ItemValue, key);
        await store.eventLog.transactional.append(key, change(-1));
        await store.eventLog.append(key, change(2));
        await stale.commit();

        validateOnly = store.unitOfWorkManager.begin();
        await store.decisionReads!.get(ItemValue, key);
        await validateOnly.commit();
        persistedValues = (await store.eventLog.getFromSequenceNumber(EventSequenceNumber.first, key, [ItemValueChanged]))
            .map(event => event.content.value);
    });
    afterAll(() => client?.dispose());

    it('should refuse the stale commit', () => stale.isSuccess.should.be.false);
    it('should identify the stale model and key', () => stale.getDecisionConflicts!().should.deep.equal([{ readModelType: ItemValue, key }]));
    it('should validate a fresh guard without writing events', () => validateOnly.isSuccess.should.be.true);
    it('should not write the event from the refused unit of work', () => persistedValues.should.deep.equal([1, 2]));
});
