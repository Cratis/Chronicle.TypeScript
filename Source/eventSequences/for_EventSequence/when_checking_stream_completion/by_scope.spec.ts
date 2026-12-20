// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { createSequence, sequenceRoute } from '../given/stream_completion.fixture.js';

chai.should();

describe('when checking completion by scope', () => {
    it('should send the supplied dimensions and return false for a nonmatching scope', async () => {
        const { sequence, isStreamScopeCompleted } = createSequence();
        isStreamScopeCompleted.mockResolvedValue({ Data: { IsCompleted: false } });

        const result = await sequence.isStreamCompleted({ eventSourceType: 'order', eventSourceId: 'source', eventStreamId: 'draft' });

        isStreamScopeCompleted.mock.calls[0][0].should.deep.equal({
            ...sequenceRoute, EventSourceId: 'source', EventSourceType: 'order', EventStreamType: '', EventStreamId: 'draft'
        });
        result.should.equal(false);
    });
});
