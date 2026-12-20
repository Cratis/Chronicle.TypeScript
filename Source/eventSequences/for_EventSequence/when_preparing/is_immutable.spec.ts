// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { PreparedEvent } from '../../index.js';
import { EventType, EventTypeGeneration, EventTypeId } from '../../../events/index.js';
import { a_prepared_sequence, verified, PreparedOrder } from '../given_a_prepared_sequence.fixture.js';

chai.should();

function tryMutate(change: () => void) {
    try { change(); } catch { /* a frozen snapshot may refuse the change */ }
}

describe('when nested prepared values are mutated after preparing', () => {
    let appended: { EventType: { Id: string; Generation: number } };
    let verifiedRequest: { EventType: { Id: string; Generation: number } };
    beforeEach(async () => {
        const { sequence, append, verifyContent } = a_prepared_sequence([], verified(1));
        const prepared = await sequence.prepare(new PreparedOrder());
        tryMutate(() => { (prepared.eventType.id as { value: string }).value = 'other'; });
        tryMutate(() => { (prepared.eventType.generation as { value: number }).value = 9; });
        tryMutate(() => { (prepared.tags as string[]).push('injected'); });
        await sequence.appendPrepared('source', prepared);
        await sequence.verifyContent({ value: 1n } as never, prepared);
        appended = append.mock.calls[0][0];
        verifiedRequest = verifyContent.mock.calls[0][0];
    });
    it('should append the captured event type', () => appended.EventType.Id.should.equal('prepared-order'));
    it('should append the captured generation', () => appended.EventType.Generation.should.equal(1));
    it('should verify the captured event type', () => verifiedRequest.EventType.Id.should.equal('prepared-order'));
    it('should verify the captured generation', () => verifiedRequest.EventType.Generation.should.equal(1));
});

describe('when constructing a prepared event directly', () => {
    let thrown: unknown;
    beforeEach(() => {
        const { sequence } = a_prepared_sequence();
        const construct = PreparedEvent as unknown as new (...args: unknown[]) => PreparedEvent;
        try {
            new construct({}, sequence, new PreparedOrder(), new EventType(new EventTypeId('forged'), EventTypeGeneration.first), 'forged', undefined, []);
        } catch (error) {
            thrown = error;
        }
    });
    it('should be refused', () => (thrown instanceof TypeError).should.be.true);
});
