// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { field } from '@cratis/fundamentals';
import { ChronicleClient, ChronicleOptions, eventStore, eventType, handles, reactor,
    type IClientArtifactsProvider, type IEventStore } from '../../index.js';

const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;
const producer = `producer-${randomUUID()}`;
const consumer = `consumer-${randomUUID()}`;

@eventType('order-placed')
@eventStore(producer)
class OrderPlaced {
    @field(String) value = '';
}

@eventType('order-shipped')
@eventStore(producer)
class OrderShipped {
    @field(String) value = '';
}

@reactor('orders-reactor')
class OrdersReactor {
    @handles(OrderPlaced)
    onPlaced(_event: OrderPlaced) {}
}

@reactor('shipping-reactor')
class ShippingReactor {
    @handles(OrderShipped)
    onShipped(_event: OrderShipped) {}
}

const noArtifacts: IClientArtifactsProvider = {
    eventTypes: [], reactors: [], reducers: [], readModels: [], projections: [], seeders: [],
    constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!connectionString)('when two services with different event types share a source against a kernel', () => {
    const clients: ChronicleClient[] = [];
    let target: IEventStore;

    const aService = (programIdentifier: string, artifacts: Partial<IClientArtifactsProvider>) => {
        const client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            programIdentifier, discoveryPatterns: [], clientArtifactsProvider: { ...noArtifacts, ...artifacts }
        }));
        clients.push(client);
        return client;
    };

    beforeAll(async () => {
        await aService('producer', { eventTypes: [OrderPlaced, OrderShipped] }).getEventStore(producer);
        [target] = await Promise.all([
            aService('orders', { eventTypes: [OrderPlaced], reactors: [OrdersReactor] }).getEventStore(consumer),
            aService('shipping', { eventTypes: [OrderShipped], reactors: [ShippingReactor] }).getEventStore(consumer)
        ]);
    });

    afterAll(() => clients.forEach(client => client.dispose()));

    it('should forward the event types of both', () => vi.waitFor(async () => {
        const subscription = (await target.subscriptions.getAll()).find(definition => definition.id.value === producer);
        expect(subscription?.eventTypes.map(type => type.id.value).sort()).toEqual(['order-placed', 'order-shipped']);
    }, { timeout: 30_000, interval: 250 }));
});
