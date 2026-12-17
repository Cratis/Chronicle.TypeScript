// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { createChannel, type Channel } from 'nice-grpc';
import { ChronicleConnection } from '../../ChronicleConnection.js';

chai.should();
vi.mock('nice-grpc', { spy: true });

describe('when disconnecting more than once and then disposing', () => {
    let connection: ChronicleConnection;
    let closes: number;

    beforeEach(async () => {
        vi.clearAllMocks();
        connection = new ChronicleConnection({ connectionString: 'chronicle://localhost:35000?skipCompatibilityCheck=true' });
        await connection.connect();
        const channel = vi.mocked(createChannel).mock.results[0].value as Channel;
        const close = vi.spyOn(channel, 'close');

        // As when a terminal failure, the attempt that was running and the client's disposal each release the transport.
        connection.disconnect();
        connection.disconnect();
        connection.dispose();
        closes = close.mock.calls.length;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should close the channel once', () => closes.should.equal(1));
});
