// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { Tag } from '../../../events/index.js';
import { EventSequenceNumber, type EventSequencePage } from '../../index.js';
import { createSequence, ReadRecorded, wireEvent } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when getting a forward page with filters', () => {
    let request: object;
    let signal: AbortSignal;
    let sentSignal: unknown;
    let result: EventSequencePage;

    beforeEach(async () => {
        const { sequence, page } = createSequence();
        page.mockResolvedValue({ Data: { Events: [wireEvent(6n)], Next: 7n } });
        signal = new AbortController().signal;
        result = await sequence.getPage({
            from: new EventSequenceNumber(5n),
            until: new EventSequenceNumber(9n),
            count: 1,
            filter: {
                eventSourceId: 'source', eventSourceType: 'Orders', eventStreamType: 'OrdersStream', eventStreamId: 'stream',
                eventTypes: [ReadRecorded], tags: ['new', new Tag('reviewed')]
            }
        }, { signal });
        request = page.mock.calls[0][0];
        sentSignal = page.mock.calls[0][1]?.signal;
    });

    it('should send every filter and both inclusive bounds', () => {
        request.should.deep.equal({
            EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'event-log', From: 5n, Until: 9n, Count: 1, Backward: false,
            EventSourceId: 'source', EventSourceType: 'Orders', EventStreamType: 'OrdersStream', EventStreamId: 'stream',
            EventTypeIds: 'ReadRecorded', Tags: 'new,reviewed'
        });
    });

    it('should pass cancellation to the RPC', () => chai.assert.strictEqual(sentSignal, signal));
    it('should map the event content', () => result.events.map(event => event.content).should.deep.equal([{ amount: 42 }]));
    it('should map the event type', () => result.events.map(event => event.eventType.id.value).should.deep.equal(['ReadRecorded']));
    it('should return the inclusive continuation cursor', () => result.next!.value.should.equal(7n));
    it('should report that more events are available', () => result.hasMore.should.equal(true));
});
