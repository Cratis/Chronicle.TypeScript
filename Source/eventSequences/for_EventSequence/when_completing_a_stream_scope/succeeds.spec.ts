// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ClosedStreamScope, EventSequenceNumber } from '../../index.js';
import { createSequence, sequenceRoute } from '../given/stream_completion.fixture.js';

chai.should();

describe('when completing a stream scope', () => {
    it('should send the scoped tail guard and return the sequence number at completion', async () => {
        const { sequence, completeStreamScope } = createSequence();
        const tail = new EventSequenceNumber(9007199254740993n);
        completeStreamScope.mockResolvedValue({ Response: { IsSuccess: true, SequenceNumber: tail.value, Error: 0 } });

        const result = await sequence.completeStream(ClosedStreamScope.forEventSource('source'), tail);

        completeStreamScope.mock.calls[0][0].should.deep.equal({
            ...sequenceRoute, EventSourceId: 'source', EventSourceType: '', EventStreamType: '', EventStreamId: '',
            ExpectedTailSequenceNumber: tail.value
        });
        result.should.deep.equal({ isSuccess: true, sequenceNumber: tail });
    });
});
