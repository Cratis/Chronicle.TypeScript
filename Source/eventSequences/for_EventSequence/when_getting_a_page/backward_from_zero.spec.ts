// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EventSequenceNumber, EventSequenceReadDirection, type EventSequencePageRequest } from '../../index.js';
import { createSequence, wireEvent } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when a page is bounded to sequence zero', () => {
    const zero = new EventSequenceNumber(0n);
    it.each<{ request: EventSequencePageRequest; returned: bigint; expected: bigint[] }>([
        { request: { count: 5, direction: EventSequenceReadDirection.backward, from: zero }, returned: 0n, expected: [0n] },
        { request: { count: 5, until: zero }, returned: 2n, expected: [] },
        { request: { count: 5, from: new EventSequenceNumber(5n), until: zero }, returned: 0n, expected: [] },
        { request: { count: 5, direction: EventSequenceReadDirection.backward, from: zero, until: new EventSequenceNumber(5n) }, returned: 0n, expected: [] }
    ])('should read only zero even when the kernel cannot receive an explicit zero bound', async ({ request, returned, expected }) => {
        const { sequence, page } = createSequence();
        page.mockResolvedValue({ Data: { Events: [wireEvent(returned)], Next: returned + 1n } });
        const result = await sequence.getPage(request);
        page.mock.calls[0][0].should.include({ From: 0n, Until: 0n, Count: 1, Backward: false });
        [result.events.map(event => event.context.sequenceNumber), result.next, result.hasMore].should.deep.equal([expected, undefined, false]);
    });
});
