// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ClosedStreamOrigin as WireClosedStreamOrigin } from '@cratis/chronicle.contracts';
import { ClosedStreamOrigin, EventSequenceNumber } from '../../index.js';
import { createSequence, sequenceRoute } from '../given/stream_completion.fixture.js';

chai.should();

describe('when listing all closed streams', () => {
    it('should request all scopes and map event-owned and legacy manual closures', async () => {
        const { sequence, closedStreams } = createSequence();
        closedStreams.mockResolvedValue({ Data: [
            {
                EventSourceId: 'source', EventSourceType: 'order', EventStreamType: 'orders', EventStreamId: 'draft',
                Origin: WireClosedStreamOrigin.ClosingEvent, ClosedBy: 'closed-order', SequenceNumber: 9007199254740994n,
                ClosedAt: { Value: '2025-07-10T16:30:00.0000000+02:00' }
            }, {
                EventSourceId: '', EventSourceType: '', EventStreamType: 'orders', EventStreamId: '',
                Origin: WireClosedStreamOrigin.CompleteStream, ClosedBy: '', SequenceNumber: EventSequenceNumber.unset.value
            }
        ] });

        const result = await sequence.getClosedStreams();

        closedStreams.mock.calls[0][0].should.deep.equal({
            ...sequenceRoute, EventSourceId: '', EventSourceType: '', EventStreamType: '', EventStreamId: ''
        });
        result.should.deep.equal([
            {
                scope: { eventSourceId: 'source', eventSourceType: 'order', eventStreamType: 'orders', eventStreamId: 'draft' },
                origin: ClosedStreamOrigin.closingEvent, closedBy: 'closed-order', sequenceNumber: new EventSequenceNumber(9007199254740994n),
                closedAt: new Date('2025-07-10T14:30:00.000Z')
            }, {
                scope: { eventSourceId: undefined, eventSourceType: undefined, eventStreamType: 'orders', eventStreamId: undefined },
                origin: ClosedStreamOrigin.completeStream, closedBy: undefined, sequenceNumber: EventSequenceNumber.unset, closedAt: undefined
            }
        ]);
    });
});
