// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ClientError, Status } from 'nice-grpc-common';
import { vi } from 'vitest';
import { ContentVerificationResult, EventSequenceNumber, PreparedEventBelongsToAnotherSequence } from '../../index.js';
import { a_prepared_sequence, PreparedOrder, verified } from '../given_a_prepared_sequence.fixture.js';

chai.should();

// Wire values: Unavailable = 0, Equal = 1, Different = 2, UNRECOGNIZED = -1 (a result this client does not know).
describe('when verifying content', () => {
    for (const [wire, expected] of [
        [1, ContentVerificationResult.equal],
        [2, ContentVerificationResult.different],
        [0, ContentVerificationResult.unavailable],
        [-1, ContentVerificationResult.unavailable],
        [99, ContentVerificationResult.unavailable]
    ] as const) {
        it(`should map wire result ${wire} to ${expected}`, async () => {
            const { sequence } = a_prepared_sequence([], verified(wire));
            const prepared = await sequence.prepare(new PreparedOrder());
            (await sequence.verifyContent(new EventSequenceNumber(5n), prepared)).should.equal(expected);
        });
    }

    it('should send the stored position, type, content and event source', async () => {
        const { sequence, verifyContent } = a_prepared_sequence([], verified(1));
        const prepared = await sequence.prepare(new PreparedOrder());
        await sequence.verifyContent(new EventSequenceNumber(5n), prepared, 'source');
        verifyContent.mock.calls[0][0].should.deep.equal({
            EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'event-log', SequenceNumber: 5n,
            EventType: { Id: 'prepared-order', Generation: 1, Tombstone: false },
            Content: prepared.content, EventSourceId: 'source'
        });
    });

    it('should send an empty event source when none is given', async () => {
        const { sequence, verifyContent } = a_prepared_sequence([], verified(1));
        await sequence.verifyContent(new EventSequenceNumber(5n), await sequence.prepare(new PreparedOrder()));
        verifyContent.mock.calls[0][0].EventSourceId.should.equal('');
    });

    it('should refuse an event prepared by another sequence without calling the kernel', async () => {
        const { sequence, another, verifyContent } = a_prepared_sequence([], verified(1));
        const prepared = await sequence.prepare(new PreparedOrder());
        let error: unknown;
        try { await another.verifyContent(new EventSequenceNumber(5n), prepared); } catch (e) { error = e; }
        error!.should.be.instanceOf(PreparedEventBelongsToAnotherSequence);
        verifyContent.mock.calls.should.have.lengthOf(0);
    });

    it('should report unavailable against a kernel that does not implement verification', async () => {
        const unimplemented = vi.fn().mockRejectedValue(new ClientError('/x', Status.UNIMPLEMENTED, 'no'));
        const { sequence } = a_prepared_sequence([], unimplemented);
        const prepared = await sequence.prepare(new PreparedOrder());
        (await sequence.verifyContent(new EventSequenceNumber(5n), prepared)).should.equal(ContentVerificationResult.unavailable);
    });

    it('should not hide other kernel failures', async () => {
        const failing = vi.fn().mockRejectedValue(new ClientError('/x', Status.UNAVAILABLE, 'down'));
        const { sequence } = a_prepared_sequence([], failing);
        const prepared = await sequence.prepare(new PreparedOrder());
        let error: unknown;
        try { await sequence.verifyContent(new EventSequenceNumber(5n), prepared); } catch (e) { error = e; }
        error!.should.be.instanceOf(ClientError);
    });
});
