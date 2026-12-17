// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { createChannel } from 'nice-grpc';
import { ChronicleConnection } from '../../ChronicleConnection.js';
import { LeastConnectionsLoadBalancerStrategy } from '../../LeastConnectionsLoadBalancerStrategy.js';

chai.should();
vi.mock('nice-grpc', { spy: true });

describe.each(['dispose', 'disconnect'] as const)('when calling %s while a channel build is selecting a server', close => {
    let connection: ChronicleConnection;
    let selectionSignal: AbortSignal | undefined;
    let selectionAbortedAtClose: boolean | undefined;

    beforeEach(async () => {
        vi.clearAllMocks();
        let releaseSelection!: () => void;
        const selectionReleased = new Promise<void>(release => { releaseSelection = release; });
        vi.spyOn(LeastConnectionsLoadBalancerStrategy.prototype, 'select')
            .mockImplementationOnce(async (candidates, signal) => {
                selectionSignal = signal;
                await selectionReleased;
                return candidates[0];
            });

        connection = new ChronicleConnection({ connectionString: 'chronicle://localhost:35000?skipCompatibilityCheck=true' });
        void connection.connect().catch(() => undefined);
        await new Promise<void>(done => setImmediate(done));
        connection[close]();
        selectionAbortedAtClose = selectionSignal?.aborted;

        releaseSelection();
        await new Promise<void>(done => setImmediate(done));
    });

    afterEach(() => {
        connection.dispose();
        vi.restoreAllMocks();
    });

    // The selection stops its probes and reservation when the connection it selects for is closed.
    it('should abort the selection', () => (selectionAbortedAtClose ?? false).should.be.true);
    it('should not create a channel', () => vi.mocked(createChannel).mock.calls.should.have.lengthOf(0));
});
