// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { randomUUID } from 'node:crypto';
import { type ExternalServiceResponse, ExternalServiceEndpointType } from '@cratis/chronicle.contracts';
import { afterAll, beforeAll, chai, describe, it } from 'vitest';
import { ChronicleClient } from '../../../ChronicleClient.js';
import { ChronicleOptions } from '../../../ChronicleOptions.js';
import type { IClientArtifactsProvider } from '../../../artifacts/index.js';
import type { ChronicleConnection } from '../../../connection/index.js';

chai.should();

// The kernel's read of a service does not return its write operations, so that they are usable is proven by the external
// service sink specifications; this one proves the service is registered, from the options, as the store opens.
// Runs against a real Chronicle kernel; skipped locally unless the connection string is set (see vitest.integration.config.ts).
// In CI it never skips, so a missing connection string or unreachable kernel fails instead of passing vacuously.
const connectionString = process.env.CHRONICLE_INTEGRATION_CONNECTION_STRING;

const artifacts: IClientArtifactsProvider = {
    eventTypes: [], readModels: [], reactors: [], reducers: [], seeders: [], constraints: [], projections: [], webhooks: [],
    eventTypeMigrations: [], globalForHandlers: []
};

describe.skipIf(!connectionString && !process.env.CI)('when declaring external services in the options against a kernel', () => {
    const storeName = `ExternalOptions${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    let client: ChronicleClient;
    let registered: ExternalServiceResponse[];

    beforeAll(async () => {
        client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString!, {
            discoveryPatterns: [],
            clientArtifactsProvider: artifacts,
            externalServices: [{
                name: 'Customers',
                configure: builder => builder
                    .http('http://customers.example.test')
                    .allowWrites()
                    .httpUpsert('PutCustomer', 'PUT', '/customers/{key}')
                    .httpRemove('DeleteCustomer', 'DELETE', '/customers/{key}', operation => operation.withoutBody())
                    .httpRead('GetCustomer', 'GET', '/customers/{key}')
            }]
        }));
        const store = await client.getEventStore(storeName);

        const connection = (store as unknown as { _connection: ChronicleConnection })._connection;
        registered = (await connection.externalServices.getExternalServices({ EventStore: storeName })).Data;
    });

    afterAll(() => client?.dispose());

    it('should have registered the service when the store opened', () => registered.map(_ => _.Name).should.include('Customers'));
    it('should register it as an HTTP service', () => find().EndpointType.should.equal(ExternalServiceEndpointType.Http));
    it('should keep the url', () => find().Url.should.equal('http://customers.example.test'));

    function find() {
        return registered.find(_ => _.Name === 'Customers')!;
    }
});
