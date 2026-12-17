// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { field } from '@cratis/fundamentals';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppendOutcome, ChronicleClient, ChronicleOptions, IdempotencyConflictReason, eventType,
    type IClientArtifactsProvider, type IEventSequence } from '../../../index.js';

const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;

@eventType()
class RevisableOrderNote {
    @field(String) note = '';
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [RevisableOrderNote], reactors: [], reducers: [], readModels: [], seeders: [],
    constraints: [], projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

const note = (value: string) => Object.assign(new RevisableOrderNote(), { note: value });

describe.skipIf(!connectionString && !process.env.CI)('when appending once or revising against a kernel', () => {
    let client: ChronicleClient;
    let sequence: IEventSequence;

    beforeAll(async () => {
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [], clientArtifactsProvider: artifacts
        }));
        const storeName = `KeyedAndRevised${randomUUID().replaceAll('-', '').slice(0, 12)}`;
        sequence = (await client.getEventStore(storeName)).eventLog;
    });
    afterAll(() => client?.dispose());

    it('should reuse the sequence number for the same event and refuse different content for the same key', async () => {
        const source = randomUUID();
        const key = randomUUID();
        const first = await sequence.appendOnce(source, note('original'), key);
        const retry = await sequence.appendOnce(source, note('original'), key);
        const conflict = await sequence.appendOnce(source, note('different'), key);

        expect(first).toMatchObject({ isSuccess: true, outcome: AppendOutcome.appended });
        expect(retry).toMatchObject({ isSuccess: true, outcome: AppendOutcome.alreadyAppended, sequenceNumber: first.sequenceNumber });
        expect(conflict).toMatchObject({ isSuccess: false, idempotencyConflicts: [
            { key, existingSequenceNumber: first.sequenceNumber, reason: IdempotencyConflictReason.content }
        ] });
        const events = await sequence.getForEventSourceIdAndEventTypes(source, [RevisableOrderNote]);
        expect(events.map(({ content }) => content)).toEqual([{ note: 'original' }]);
    });

    it('should make revised content visible at the original event sequence number', async () => {
        const source = randomUUID();
        const append = await sequence.append(source, note('original'));
        expect(append.isSuccess).toBe(true);
        await sequence.revise(append.sequenceNumber, note('corrected'));

        await vi.waitFor(async () => {
            const events = await sequence.getForEventSourceIdAndEventTypes(source, [RevisableOrderNote]);
            expect(events).toMatchObject([{ content: { note: 'corrected' }, context: { sequenceNumber: append.sequenceNumber.value } }]);
        }, { timeout: 20_000, interval: 250 });
    }, 30_000);
});
