// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { createChannel } from 'nice-grpc';
import { ChronicleConnection } from '../../ChronicleConnection.js';

chai.should();
vi.mock('nice-grpc', { spy: true });

describe('when disconnecting after clients are installed', () => {
    let connection: ChronicleConnection;
    let channelsBeforeDisconnect: number;

    beforeEach(async () => {
        vi.clearAllMocks();
        connection = new ChronicleConnection({ connectionString: 'chronicle://localhost:35000?skipCompatibilityCheck=true' });
        await connection.connect();
        channelsBeforeDisconnect = vi.mocked(createChannel).mock.calls.length;

        connection.disconnect();
        await connection.hasKernelCapability('any-capability');
        await connection.getKernelVersion();
    });

    afterEach(() => {
        connection.dispose();
        vi.restoreAllMocks();
    });

    it('should have created a channel before disconnecting', () => channelsBeforeDisconnect.should.equal(1));
    it('should not create a new channel for later calls', () => vi.mocked(createChannel).mock.calls.should.have.lengthOf(1));
});
