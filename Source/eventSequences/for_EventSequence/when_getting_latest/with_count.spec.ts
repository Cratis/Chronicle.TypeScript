// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { createSequence, wireEvent } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when getting the latest events', () => {
    it('should start at the tail and return the events in backward order', async () => {
        const { sequence, page } = createSequence();
        page.mockResolvedValue({ Data: { Events: [wireEvent(12n), wireEvent(11n)], Next: 10n } });
        const result = await sequence.getLatest(2, { eventStreamId: 'stream' });
        page.mock.calls[0][0].should.include({
            From: 0n, Until: 0n, Count: 2, Backward: true, EventStreamId: 'stream',
            EventSourceType: '', EventSourceId: '', EventStreamType: '', EventTypeIds: '', Tags: ''
        });
        result.events.map(event => event.context.sequenceNumber).should.deep.equal([12n, 11n]);
    });
});
