// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { createChannel } from 'nice-grpc';
import { ChronicleConnection } from '../../ChronicleConnection.js';
import { ChronicleServerAddressResolver } from '../../ChronicleServerAddressResolver.js';

chai.should();
vi.mock('nice-grpc', { spy: true });

describe.each(['dispose', 'disconnect'] as const)('when calling %s while a channel build is resolving addresses', close => {
    let connection: ChronicleConnection;
    let outcomeAtClose: string;
    let generationAtClose: number;

    beforeEach(async () => {
        vi.clearAllMocks();
        const resolve = ChronicleServerAddressResolver.prototype.resolve;
        let releaseResolution!: () => void;
        const resolutionReleased = new Promise<void>(release => { releaseResolution = release; });
        vi.spyOn(ChronicleServerAddressResolver.prototype, 'resolve')
            .mockImplementationOnce(async function (this: ChronicleServerAddressResolver, ...args) {
                await resolutionReleased;
                return resolve.apply(this, args);
            });

        connection = new ChronicleConnection({ connectionString: 'chronicle://localhost:35000?skipCompatibilityCheck=true' });
        let outcome = 'pending';
        void connection.connect().then(() => { outcome = 'connected'; }, (error: unknown) => {
            outcome = error instanceof Error ? error.name : 'unknown error';
        });
        connection[close]();
        generationAtClose = connection.transportGeneration;
        await new Promise<void>(done => setImmediate(done));

        outcomeAtClose = outcome;
        releaseResolution();
        await new Promise<void>(done => setImmediate(done));
    });

    afterEach(() => {
        connection.dispose();
        vi.restoreAllMocks();
    });

    it('should reject the waiter before address resolution completes', () => outcomeAtClose.should.equal('AbortError'));
    it('should not create a channel', () => vi.mocked(createChannel).mock.calls.should.have.lengthOf(0));
    it('should not install clients', () => connection.transportGeneration.should.equal(generationAtClose));
});
