// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EventSequenceNumber } from '../../index.js';
import { createSequence, wireEvent } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when an ordinary read has no erasure metadata', () => {
    it('should preserve the event shape without an erased properties field', async () => {
        const { sequence, fromSequenceNumber } = createSequence();
        fromSequenceNumber.mockResolvedValue({ Data: [wireEvent(0n)] });
        const [event] = await sequence.getFromSequenceNumber(new EventSequenceNumber(0n));
        event.should.not.have.own.property('erasedProperties');
    });
});
