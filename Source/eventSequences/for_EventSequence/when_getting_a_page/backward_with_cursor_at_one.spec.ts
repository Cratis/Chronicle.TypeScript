// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EventSequenceNumber, EventSequenceReadDirection } from '../../index.js';
import { createSequence, ReadRecorded, wireEvent } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when the kernel returns a zero continuation cursor', () => {
    it.each([
        { firstMatch: 0n, next: 0n, continued: [0n] },
        { firstMatch: 1n, next: undefined, continued: undefined }
    ])('should continue a full backward page ending at one only when the first match is zero (first match: $firstMatch)', async ({ firstMatch, next, continued }) => {
        const { sequence, page } = createSequence();
        page.mockResolvedValueOnce({ Data: { Events: [wireEvent(1n)], Next: 0n } });
        page.mockResolvedValue({ Data: { Events: [wireEvent(firstMatch)], Next: firstMatch + 1n } });
        const request = {
            count: 1,
            direction: EventSequenceReadDirection.backward,
            from: new EventSequenceNumber(1n),
            filter: {
                eventSourceId: 'source', eventSourceType: 'Orders', eventStreamType: 'OrdersStream', eventStreamId: 'stream',
                eventTypes: [ReadRecorded], tags: ['new']
            }
        };
        const signal = new AbortController().signal;
        const result = await sequence.getPage(request, { signal });
        const continuation = result.next && await sequence.getPage({ ...request, from: result.next });

        [result.next?.value, result.hasMore, continuation?.events.map(event => event.context.sequenceNumber)]
            .should.deep.equal([next, next !== undefined, continued]);
        chai.assert.deepEqual(page.mock.calls[1], [{ ...page.mock.calls[0][0], From: 0n, Until: 0n, Count: 1, Backward: false }, { signal }]);
    });

    it.each([
        { name: 'a short backward page', direction: EventSequenceReadDirection.backward, count: 5, last: 1n },
        { name: 'a backward page already at zero', direction: EventSequenceReadDirection.backward, count: 1, last: 0n },
        { name: 'a backward page bounded at one', direction: EventSequenceReadDirection.backward, count: 1, last: 1n, until: new EventSequenceNumber(1n) },
        { name: 'a forward page', direction: EventSequenceReadDirection.forward, count: 1, last: 1n }
    ])('should not report a zero continuation for $name', async ({ direction, count, last, until }) => {
        const { sequence, page } = createSequence();
        page.mockResolvedValueOnce({ Data: { Events: [wireEvent(last)], Next: 0n } });
        const result = await sequence.getPage({ count, direction, from: new EventSequenceNumber(1n), until });
        [result.next, result.hasMore].should.deep.equal([undefined, false]);
    });
});
