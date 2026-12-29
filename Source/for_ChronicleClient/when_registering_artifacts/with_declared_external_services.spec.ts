// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AddExternalServicesRequest } from '@cratis/chronicle.contracts';
import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';

chai.should();

const calls = vi.hoisted(() => ({ order: [] as string[], services: [] as unknown[] }));

vi.mock('../../connection/ChronicleConnection', () => ({
    ChronicleConnection: class {
        async resetChannel() {}
        async connect() {}
        disconnect() {}
        server = { getVersionInfo: async () => ({}) };
        eventStores = { ensureEventStore: async () => ({ IsAuthorized: true }) };
        externalServices = {
            addExternalServices: async (request: unknown) => {
                calls.order.push('external-services');
                calls.services.push(request);
                return { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [] };
            }
        };
        eventTypes = new Proxy({}, { get: () => async () => { calls.order.push('artifacts'); return {}; } });
        constraints = new Proxy({}, { get: () => async () => ({}) });
        projections = new Proxy({}, { get: () => async () => ({}) });
        readModels = new Proxy({}, { get: () => async () => ({}) });
        webhooks = new Proxy({}, { get: () => async () => ({}) });
        eventSeeding = new Proxy({}, { get: () => async () => ({}) });
    }
}));
vi.mock('../../connection/KernelKeepAlive', () => ({
    KernelKeepAlive: class { async start() {} }
}));

describe('when getting an event store with external services declared in the options', () => {
    let client: ChronicleClient;

    beforeEach(async () => {
        calls.order.length = 0;
        calls.services.length = 0;
        client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
            discoveryPatterns: [],
            externalServices: [{
                name: 'Customers',
                configure: builder => builder.http('https://customers.example.test').allowWrites().httpUpsert('Put', 'PUT', '/customers/{key}')
            }]
        }));
        await client.getEventStore('store');
    });
    afterEach(() => client.dispose());

    it('should register the service before any artifact, as a read model stored in it is refused without it', () => calls.order[0].should.equal('external-services'));
    it('should register it once', () => calls.services.should.have.lengthOf(1));
    it('should register it in the event store', () => (calls.services[0] as AddExternalServicesRequest).EventStore.should.equal('store'));
    it('should register it with its name', () => (calls.services[0] as AddExternalServicesRequest).ExternalServices[0].Name.should.equal('Customers'));
});
