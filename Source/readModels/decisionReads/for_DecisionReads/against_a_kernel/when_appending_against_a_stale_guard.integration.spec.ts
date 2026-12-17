// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient, ChronicleOptions, EventSequenceNumber, eventType, fromEvent, setFrom,
    type GuardedAppendResult, type IClientArtifactsProvider } from '../../../../index.js';

chai.should();
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;

@eventType()
class DecisionValueChanged { @field(Number) value = 0; }

@fromEvent(DecisionValueChanged)
class DecisionValue {
    @field(String) id = '';
    @setFrom(DecisionValueChanged) @field(Number) value = 0;
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [DecisionValueChanged], eventSources: [], readModels: [DecisionValue], reactors: [], reducers: [],
    seeders: [], constraints: [], projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};
const change = (value: number) => Object.assign(new DecisionValueChanged(), { value });

describe.skipIf(!connectionString && !process.env.CI)('when guarding an append against a real event log', () => {
    let client: ChronicleClient;
    const key = randomUUID();
    let stale: GuardedAppendResult;
    let fresh: GuardedAppendResult;
    let validation: GuardedAppendResult;
    let persistedValues: unknown[];

    beforeAll(async () => {
        const name = `DecisionReads${randomUUID().replaceAll('-', '').slice(0, 12)}`;
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, { discoveryPatterns: [], clientArtifactsProvider: artifacts }));
        const store = await client.getEventStore(name);
        const decisions = store.decisionReads!;
        const log = store.eventLog;

        await log.append(key, change(1));
        const read = await decisions.getDetached(DecisionValue, key);
        await log.append(key, change(2));
        stale = await decisions.appendMany(log, [{ eventSourceId: key, event: change(-1) }], [read]);

        const current = await decisions.getDetached(DecisionValue, key);
        await log.append(randomUUID(), change(3));
        fresh = await decisions.appendMany(log, [{ eventSourceId: key, event: change(4) }], [current]);
        validation = await decisions.appendMany(log, [], [await decisions.getDetached(DecisionValue, key)]);
        persistedValues = (await log.getFromSequenceNumber(EventSequenceNumber.first, key, [DecisionValueChanged]))
            .map(event => (event.content as DecisionValueChanged).value);
    });
    afterAll(() => client?.dispose());

    it('should refuse a stale guard', () => stale.isSuccess.should.be.false);
    it('should report which read became stale', () => stale.conflicts.should.deep.equal([{ readModelType: DecisionValue, key }]));
    it('should accept a fresh guard despite an unrelated source advancing the log', () => fresh.isSuccess.should.be.true);
    it('should accept a validate-only batch', () => validation.isSuccess.should.be.true);
    it('should only persist the accepted events for the guarded source', () => persistedValues.should.deep.equal([1, 2, 4]));
});
