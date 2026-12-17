// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { createServer, type ServiceImplementation } from 'nice-grpc';
import { ConnectionServiceDefinition } from '@cratis/chronicle.contracts';
import { ChronicleConnection } from '../../ChronicleConnection.js';
import { ChronicleServerAddressResolver } from '../../ChronicleServerAddressResolver.js';

chai.should();

describe('when resetting the channel while a slow eager build is still resolving', () => {
    let server: ReturnType<typeof createServer>;
    let connection: ChronicleConnection;
    let clientsAfterReset: unknown;
    let generationAfterReset: number;

    beforeEach(async () => {
        server = createServer();
        const unused = async () => { throw new Error('Unexpected RPC'); };
        server.add(ConnectionServiceDefinition, {
            ...Object.fromEntries(Object.keys(ConnectionServiceDefinition.methods).map(name => [name, unused])),
            checkCompatibility: async () => ({ IsCompatible: true, Incompatibilities: [], ServerVersion: '19.37.4' })
        } as ServiceImplementation<typeof ConnectionServiceDefinition>);
        const port = await server.listen('127.0.0.1:0');

        const resolve = ChronicleServerAddressResolver.prototype.resolve;
        let releaseEagerBuild!: () => void;
        const eagerBuildReleased = new Promise<void>(release => releaseEagerBuild = release);
        vi.spyOn(ChronicleServerAddressResolver.prototype, 'resolve')
            .mockImplementationOnce(async function (this: ChronicleServerAddressResolver, ...args) {
                await eagerBuildReleased;
                return resolve.apply(this, args);
            });

        connection = new ChronicleConnection({ connectionString: `chronicle://127.0.0.1:${port}?disableTls=true` });
        const connectingThroughTheEagerBuild = connection.connect();
        await connection.resetChannel();
        clientsAfterReset = connection.eventSequences;
        generationAfterReset = connection.transportGeneration;

        releaseEagerBuild();
        await connectingThroughTheEagerBuild;
    });

    afterEach(async () => {
        connection?.dispose();
        await server.shutdown();
        vi.restoreAllMocks();
    });

    it('should keep the clients installed by the reset', () => connection.eventSequences.should.equal(clientsAfterReset));
    it('should change the generation exactly when the clients change', () =>
        (connection.eventSequences === clientsAfterReset).should.equal(connection.transportGeneration === generationAfterReset));
    it('should connect through the clients installed by the reset', () => connection.isConnected.should.be.true);
});
