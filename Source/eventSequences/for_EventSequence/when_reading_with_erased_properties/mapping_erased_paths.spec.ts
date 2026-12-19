// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import type { AppendedEvent } from '../../../events/index.js';
import { EventSequenceNumber } from '../../index.js';
import { createSequence, ReadRecorded, wireEvent } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when reading events with erased property paths', () => {
    let request: object;
    let result: AppendedEvent[];

    beforeEach(async () => {
        const { sequence, fromSequenceNumberWithErasedProperties } = createSequence();
        const wire = wireEvent(6n, ['buyer.name', 'buyer.email']);
        fromSequenceNumberWithErasedProperties.mockResolvedValue({ Data: [wire, wireEvent(7n)] });
        result = await sequence.getFromSequenceNumberWithErasedProperties(new EventSequenceNumber(5n), 'source', [ReadRecorded]);
        request = fromSequenceNumberWithErasedProperties.mock.calls[0][0];
        wire.ErasedProperties.push('buyer.phone');
    });

    it('should pass the start and filters to the erased-properties RPC', () => {
        request.should.deep.equal({
            EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'event-log', FromEventSequenceNumber: 5n,
            EventSourceId: 'source', EventTypeIds: 'ReadRecorded'
        });
    });

    it('should return copies of nonempty path lists and omit empty path lists', () => {
        result.map(event => event.erasedProperties).should.deep.equal([['buyer.name', 'buyer.email'], undefined]);
    });
});
