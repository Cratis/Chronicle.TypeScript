// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ConnectionServiceDefinition, FederationDefinition, ServerDefinition } from '@cratis/chronicle.contracts';
import { createServer, ServerError, Status } from 'nice-grpc';
import { inspect } from 'node:util';
import { chai, describe, it, onTestFinished, vi } from 'vitest';
import { ChronicleClient, ChronicleOptions } from '../../index.js';

chai.should();

vi.mock('../../connection/fetchOAuthAccessToken.js', async importOriginal => ({
    ...await importOriginal<typeof import('../../connection/fetchOAuthAccessToken.js')>(),
    fetchOAuthAccessToken: async () => ({ access_token: 'synthetic-token', expires_in: 3600 })
}));

describe('when redeeming a federation code is rejected', () => {
    it.each(['command', 'transport'] as const)('should report the %s failure without echoing or resending the code', async rejection => {
        const code = 'synthetic-enrollment-code';
        const attempts: string[] = [];
        const server = createServer();
        server.add({ ...ConnectionServiceDefinition, methods: { checkCompatibility: ConnectionServiceDefinition.methods.checkCompatibility } }, {
            checkCompatibility: async () => ({ IsCompatible: true, Incompatibilities: [], ServerVersion: '19.258.0' })
        });
        server.add({ ...ServerDefinition, methods: { getVersionInfo: ServerDefinition.methods.getVersionInfo } }, {
            getVersionInfo: async () => ({})
        });
        server.add({ ...FederationDefinition, methods: { redeemFederationEnrollment: FederationDefinition.methods.redeemFederationEnrollment } }, {
            redeemFederationEnrollment: async request => {
                attempts.push(request.Code);
                if (rejection === 'transport') throw new ServerError(Status.UNAUTHENTICATED, request.Code);
                return { IsAuthorized: true, ExceptionMessages: [request.Code], ExceptionStackTrace: request.Code };
            }
        });

        const port = await server.listen('127.0.0.1:0');
        const client = new ChronicleClient(ChronicleOptions.forShortLivedProcess(
            `chronicle://fixture-user:fixture-password@127.0.0.1:${port}?disableTls=true`, { discoveryPatterns: [] }
        ));
        onTestFinished(async () => {
            client.dispose();
            await server.shutdown();
        });

        const failure = await client.federation.redeem(code).catch((error: unknown) => error) as Error;

        attempts.should.deep.equal([code]);
        failure.should.be.instanceOf(Error);
        if (rejection === 'command') failure.name.should.equal('ChronicleCallFailed');
        else failure.should.have.property('code', Status.UNAUTHENTICATED);
        inspect(failure).should.not.include(code);
    });
});
