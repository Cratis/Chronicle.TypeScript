// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { createSequence, sequenceRoute } from '../given/stream_completion.fixture.js';

chai.should();

describe('when checking completion by stream', () => {
    it('should send the stream type and identifier and return whether it is completed', async () => {
        const { sequence, isStreamScopeCompleted } = createSequence();
        isStreamScopeCompleted.mockResolvedValue({ Data: { IsCompleted: true } });

        const result = await sequence.isStreamCompleted('orders', 'expired');

        isStreamScopeCompleted.mock.calls[0][0].should.deep.equal({
            ...sequenceRoute, EventSourceId: '', EventSourceType: '', EventStreamType: 'orders', EventStreamId: 'expired'
        });
        result.should.equal(true);
    });
});
