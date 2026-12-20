// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ClientError, Status } from 'nice-grpc-common';
import { ClosedStreamScope, ClosedStreamScopesNotSupported } from '../../index.js';
import { createSequence, sequenceRoute } from '../given/stream_completion.fixture.js';

chai.should();

describe('when listing closed streams within a scope', () => {
    it('should forward the scope as a filter', async () => {
        const { sequence, closedStreams } = createSequence();
        closedStreams.mockResolvedValue({ Data: [] });

        await sequence.getClosedStreams(ClosedStreamScope.forStream('orders', 'draft'));

        closedStreams.mock.calls[0][0].should.deep.equal({
            ...sequenceRoute, EventSourceId: '', EventSourceType: '', EventStreamType: 'orders', EventStreamId: 'draft'
        });
    });

    it('should reject with the typed unsupported error if the kernel has no query', async () => {
        const { sequence, closedStreams } = createSequence();
        closedStreams.mockRejectedValue(new ClientError('/sequences/closedStreams', Status.UNIMPLEMENTED, 'Not implemented'));

        const error = await sequence.getClosedStreams({ eventSourceId: 'source' }).catch((error: unknown) => error);

        chai.assert.instanceOf(error, ClosedStreamScopesNotSupported);
    });
});
