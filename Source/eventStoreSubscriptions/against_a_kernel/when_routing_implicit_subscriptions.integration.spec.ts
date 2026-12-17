// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, chai, describe, it, vi } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient, ChronicleOptions, EventSequenceId, eventStore, eventType, handles, reactor,
    type IClientArtifactsProvider } from '../../index.js';

chai.should();
function should(value: unknown): ReturnType<typeof chai.expect> {
    return (value as { should: ReturnType<typeof chai.expect> }).should;
}

const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const producer = `producer-${randomUUID()}`;
const consumer = `consumer-${randomUUID()}`;
const inboxEvents: string[] = [];
const localEvents: string[] = [];

@eventType('published-event')
@eventStore(producer)
class PublishedEvent {
    @field(String) value = '';
}

@eventType('local-event')
class LocalEvent {
    @field(String) value = '';
}

@reactor('inbox-reactor')
class InboxReactor {
    @handles(PublishedEvent)
    onPublished(event: PublishedEvent) { inboxEvents.push(event.value); }
}

@reactor('local-reactor', EventSequenceId.eventLog.value)
class LocalReactor {
    @handles(LocalEvent)
    onLocal(event: LocalEvent) { localEvents.push(event.value); }

    @handles(PublishedEvent)
    onPublished(event: PublishedEvent) { localEvents.push(event.value); }
}

const producerArtifacts: IClientArtifactsProvider = {
    eventTypes: [PublishedEvent], reactors: [], reducers: [], readModels: [], projections: [], seeders: [],
    constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};
const consumerArtifacts: IClientArtifactsProvider = {
    ...producerArtifacts, eventTypes: [PublishedEvent, LocalEvent], reactors: [InboxReactor, LocalReactor]
};

describe.skipIf(!connectionString)('when routing an implicit subscription against a kernel', () => {
    let producerClient: ChronicleClient;
    let consumerClient: ChronicleClient;

    beforeAll(async () => {
        producerClient = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [], clientArtifactsProvider: producerArtifacts
        }));
        consumerClient = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [], clientArtifactsProvider: consumerArtifacts
        }));
        const source = await producerClient.getEventStore(producer);
        const target = await consumerClient.getEventStore(consumer);
        await Promise.all(['inbox-reactor', 'local-reactor'].map(id => target.reactors.waitTillSubscribed(id, { timeout: 30_000 })));

        const sourceId = randomUUID();
        const published = await source.getEventSequence(new EventSequenceId('outbox'))
            .append(sourceId, Object.assign(new PublishedEvent(), { value: 'published' }));
        if (!published.isSuccess) throw new Error('Outbox append was refused');
        await vi.waitFor(() => should(inboxEvents).not.be.empty, { timeout: 30_000, interval: 250 });

        // The local event is an ordered barrier in the same source partition after forwarding.
        const local = await target.eventLog.append(sourceId, Object.assign(new LocalEvent(), { value: 'local' }));
        if (!local.isSuccess) throw new Error('Local event append was refused');
        await vi.waitFor(() => should(localEvents).include('local'), { timeout: 30_000, interval: 250 });
    });

    afterAll(() => {
        consumerClient?.dispose();
        producerClient?.dispose();
    });

    it('should deliver the producer event to the inbox reactor', () => {
        should(inboxEvents).deep.equal(['published']);
    });

    it('should not deliver the producer event to the local reactor', () => {
        should(localEvents).deep.equal(['local']);
    });
});
