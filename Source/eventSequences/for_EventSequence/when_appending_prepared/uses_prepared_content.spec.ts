// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { a_prepared_sequence, PreparedOrder } from '../given_a_prepared_sequence.fixture.js';

chai.should();

type Wire = { Content: string; Tags: string[]; Subject: string; EventSourceId: string; EventType: { Id: string }; EventStreamId: string };

describe('when appending a prepared event with options', () => {
    let wire: Wire;
    let prepared: Awaited<ReturnType<ReturnType<typeof a_prepared_sequence>['sequence']['prepare']>>;
    let result: { sequenceNumber: { value: bigint } };
    beforeEach(async () => {
        const { sequence, append } = a_prepared_sequence();
        prepared = await sequence.prepare(new PreparedOrder());
        result = await sequence.appendPrepared('source', prepared, { tags: ['extra', 'static'], subject: 'override', streamId: 'stream' });
        wire = append.mock.calls[0][0];
    });
    it('should send the prepared content', () => wire.Content.should.equal(prepared.content));
    it('should send the prepared event type', () => wire.EventType.Id.should.equal('prepared-order'));
    it('should merge static and option tags without duplicates', () => wire.Tags.should.deep.equal(['static', 'extra']));
    it('should let the option subject win', () => wire.Subject.should.equal('override'));
    it('should apply routing options', () => wire.EventStreamId.should.equal('stream'));
    it('should return the append result', () => result.sequenceNumber.value.should.equal(7n));
});

describe('when appending a prepared event without options', () => {
    let wire: Wire;
    beforeEach(async () => {
        const { sequence, append } = a_prepared_sequence();
        await sequence.appendPrepared('source', await sequence.prepare(new PreparedOrder()));
        wire = append.mock.calls[0][0];
    });
    it('should carry the static tags', () => wire.Tags.should.deep.equal(['static']));
    it('should default the subject to the event source', () => wire.Subject.should.equal('source'));
});
