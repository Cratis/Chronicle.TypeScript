// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import type { AppendManyOnce } from '@cratis/chronicle.contracts';
import { field } from '@cratis/fundamentals';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/index.js';
import { ChronicleClient, ChronicleOptions, EventsWithDecisionReads, eventType, fromEvent, reactor, setFrom,
    type IClientArtifactsProvider, type IDecisionReads, type IEventStore } from '../../../index.js';

// Runs against a real Chronicle kernel that advertises keyed-append-guards (19.265.0 or later); skipped locally unless
// the connection string is set (see vitest.integration.config.ts). In CI it never skips.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;

@eventType()
class CreditLimitSet { @field(Number) limit = 0; }

@eventType()
class CreditRequested { @field(String) customer = ''; }

@eventType()
class CreditGranted { @field(Number) limit = 0; }

@fromEvent(CreditLimitSet)
class CreditLimit {
    @field(String) id = '';
    @setFrom(CreditLimitSet) @field(Number) limit = 0;
}

let decisionReads: IDecisionReads;
let deliveries = 0;
const targets = [randomUUID(), randomUUID()];

@reactor()
class CreditGranter {
    async creditRequested(event: CreditRequested) {
        deliveries++;
        const read = await decisionReads.getDetached(CreditLimit, event.customer);
        const granted = targets.map(eventSourceId => ({ eventSourceId, event: Object.assign(new CreditGranted(), { limit: read.instance!.limit }) }));
        return new EventsWithDecisionReads(granted, [read]);
    }
}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [CreditLimitSet, CreditRequested, CreditGranted], reactors: [CreditGranter], readModels: [CreditLimit],
    reducers: [], seeders: [], constraints: [], projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!connectionString && !process.env.CI)('when a guarded reactor effect loses its reply after the kernel committed it', () => {
    const customer = randomUUID();
    const requests: AppendManyOnce[] = [];
    let client: ChronicleClient;
    let store: IEventStore;
    let secondReplyReceived = false;

    beforeAll(async () => {
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, { discoveryPatterns: [], clientArtifactsProvider: artifacts }));
        store = await client.getEventStore(`LostReply${randomUUID().replaceAll('-', '').slice(0, 12)}`);
        decisionReads = store.decisionReads!;

        const { eventSequences } = (store as unknown as { _connection: ChronicleConnection })._connection;
        const appendManyOnce = eventSequences.appendManyOnce.bind(eventSequences);
        vi.spyOn(eventSequences, 'appendManyOnce').mockImplementation(async (request, options) => {
            requests.push(request as AppendManyOnce);
            const reply = await appendManyOnce(request, options);
            if (requests.length === 1) throw new Error('The reply was lost after the kernel committed the events.');
            secondReplyReceived = true;
            return reply;
        });

        await store.eventLog.append(customer, Object.assign(new CreditLimitSet(), { limit: 100 }));
        await store.eventLog.append(randomUUID(), Object.assign(new CreditRequested(), { customer }));
        // The kernel retries the failed partition on its own schedule.
        await vi.waitFor(() => expect(secondReplyReceived).toBe(true), { timeout: 90_000, interval: 250 });
    });
    afterAll(() => client?.dispose());

    it('should deliver the event again', () => expect(deliveries).toBeGreaterThanOrEqual(2));
    it('should guard an event source that the effect does not write to', () =>
        expect(requests[0].ConcurrencyScopes.map(({ EventSourceId }) => EventSourceId)).toContain(customer));
    it('should reuse the idempotency keys for the second delivery', () => {
        const [first, second] = requests.map(request => request.Events.map(({ IdempotencyKey }) => IdempotencyKey));
        expect(new Set(first).size).toBe(2);
        expect(second).toEqual(first);
    });
    it('should store each effect once', async () => {
        for (const target of targets) {
            const events = await store.eventLog.getForEventSourceIdAndEventTypes(target, [CreditGranted]);
            expect(events.map(({ content }) => content)).toEqual([{ limit: 100 }]);
        }
    });
});
