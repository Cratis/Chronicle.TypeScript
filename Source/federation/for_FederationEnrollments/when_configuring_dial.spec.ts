// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ConnectionServiceDefinition, FederationDefinition, ServerDefinition, type ConfigureFederationDialRequest } from '@cratis/chronicle.contracts';
import { createServer } from 'nice-grpc';
import { inspect } from 'node:util';
import { chai, describe, it, onTestFinished } from 'vitest';
import { ChronicleClient, ChronicleOptions, type FederationDialOptions } from '../../index.js';

chai.should();

const endpointDetail = 'synthetic-endpoint-detail';
const certificateDetail = 'synthetic-certificate-detail';

async function dialKernel(refusesChange = false) {
    const requests: ConfigureFederationDialRequest[] = [];
    const server = createServer();
    onTestFinished(() => server.shutdown());
    server.add({ ...ConnectionServiceDefinition, methods: { checkCompatibility: ConnectionServiceDefinition.methods.checkCompatibility } }, {
        checkCompatibility: async () => ({ IsCompatible: true, ServerVersion: '19.262.0' })
    });
    server.add({ ...ServerDefinition, methods: { getVersionInfo: ServerDefinition.methods.getVersionInfo } }, {
        getVersionInfo: async () => ({})
    });
    server.add({ ...FederationDefinition, methods: { configureFederationDial: FederationDefinition.methods.configureFederationDial } }, {
        configureFederationDial: async request => {
            requests.push(request);
            return refusesChange
                ? { IsAuthorized: true, ExceptionMessages: [endpointDetail], ExceptionStackTrace: certificateDetail }
                : { IsAuthorized: true };
        }
    });
    const port = await server.listen('127.0.0.1:0');
    const client = new ChronicleClient(ChronicleOptions.forShortLivedProcess(
        `chronicle://127.0.0.1:${port}?disableTls=true`, { discoveryPatterns: [] }
    ));
    onTestFinished(() => client.dispose());
    return { client, requests };
}

describe('when configuring federation dial', () => {
    it.each([
        {
            scenario: 'with defaults',
            options: undefined,
            expected: { Namespace: 'Default', Serve: true, ServeEventTypes: [] }
        },
        {
            scenario: 'with overrides',
            options: { namespace: 'warehouse', serve: false, serveEventTypes: ['OrderPlaced'] } satisfies FederationDialOptions,
            expected: { Namespace: 'warehouse', Serve: false, ServeEventTypes: ['OrderPlaced'] }
        }
    ])('should send the requested dial settings $scenario', async ({ options, expected }) => {
        const { client, requests } = await dialKernel();

        await client.federation.configureDial('orders', 'authority', options);

        requests.should.deep.equal([{ EventStore: 'orders', LogicalSource: 'authority', ...expected }]);
    });

    it('should report a kernel refusal without leaking details or resending the request', async () => {
        const { client, requests } = await dialKernel(true);

        const failure: unknown = await client.federation.configureDial('orders', 'authority').catch((error: unknown) => error);

        requests.should.have.length(1);
        chai.expect(failure).to.have.property('name', 'ChronicleCallFailed');
        for (const format of [String, inspect]) {
            format(failure).should.not.include(endpointDetail);
            format(failure).should.not.include(certificateDetail);
        }
    });
});
