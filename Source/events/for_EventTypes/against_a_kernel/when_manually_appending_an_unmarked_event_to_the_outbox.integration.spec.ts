// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import { EventSequenceId } from '../../../eventSequences/index.js';
import { eventType } from '../../index.js';

const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;

@eventType()
class OrderPlaced {}

const artifacts: IClientArtifactsProvider = {
    eventTypes: [OrderPlaced], readModels: [], reactors: [], reducers: [], seeders: [], constraints: [],
    projections: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!connectionString && !process.env.CI)('when manually appending an unmarked event to the outbox', () => {
    it('should be refused by the kernel as a private event', async () => {
        const client = new ChronicleClient(ChronicleOptions.forShortLivedProcess(connectionString!, {
            discoveryPatterns: [], clientArtifactsProvider: artifacts
        }));
        try {
            const store = await client.getEventStore(`OutboxVisibility${randomUUID().replaceAll('-', '')}`);
            const outbox = store.getEventSequence(EventSequenceId.outbox);

            expect(await outbox.append('order-1', new OrderPlaced())).toMatchObject({
                isSuccess: false,
                errors: [{ message: 'PrivateEventTypeCannotBeAppendedToOutbox' }]
            });
        } finally {
            await client.dispose();
        }
    });
});
