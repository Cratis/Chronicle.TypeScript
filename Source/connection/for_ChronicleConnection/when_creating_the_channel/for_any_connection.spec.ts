// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import type { ChannelOptions } from '@grpc/grpc-js';
import { createChannel } from 'nice-grpc';
import { ChronicleConnection } from '../../ChronicleConnection.js';

chai.should();
vi.mock('nice-grpc', { spy: true });

describe('when creating the channel', () => {
    let connection: ChronicleConnection;
    let options: ChannelOptions;

    beforeEach(async () => {
        vi.clearAllMocks();
        connection = new ChronicleConnection({ connectionString: 'chronicle://localhost:35000?skipCompatibilityCheck=true' });
        await connection.connect();
        options = vi.mocked(createChannel).mock.calls[0][2] as ChannelOptions;
    });

    afterEach(() => {
        connection.dispose();
        vi.restoreAllMocks();
    });

    // A resolver-supplied service config could enable a retry policy that resends an append the kernel already committed.
    it('should ignore service configs from the resolver', () => options['grpc.service_config_disable_resolution']!.should.equal(1));
    it('should disable gRPC retries', () => options['grpc.enable_retries']!.should.equal(0));
});
