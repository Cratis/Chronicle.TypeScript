// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EventSequenceNumber, EventSequenceReadDirection } from '../../index.js';
import { createSequence, wireEvent } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when the kernel returns a zero continuation cursor', () => {
    it.each([
        { direction: EventSequenceReadDirection.backward, count: 1, last: 1n, next: 0n },
        { direction: EventSequenceReadDirection.backward, count: 5, last: 1n, next: undefined },
        { direction: EventSequenceReadDirection.backward, count: 1, last: 0n, next: undefined },
        { direction: EventSequenceReadDirection.forward, count: 1, last: 1n, next: undefined }
    ])('should interpret zero after $last in the $direction direction with count $count', async ({ direction, count, last, next }) => {
        const { sequence, page } = createSequence();
        page.mockResolvedValue({ Data: { Events: [wireEvent(last)], Next: 0n } });
        const result = await sequence.getPage({ count, direction, from: new EventSequenceNumber(1n) });
        [result.next?.value, result.hasMore].should.deep.equal([next, next !== undefined]);
    });
});
