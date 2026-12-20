// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { PreparedEventBelongsToAnotherSequence } from '../../index.js';
import { a_prepared_sequence, PreparedOrder } from '../given_a_prepared_sequence.fixture.js';

chai.should();

describe('when appending an event prepared by another sequence', () => {
    let error: unknown;
    let calls: number;
    beforeEach(async () => {
        const { sequence, another, append } = a_prepared_sequence();
        const prepared = await sequence.prepare(new PreparedOrder());
        try { await another.appendPrepared('source', prepared); } catch (e) { error = e; }
        calls = append.mock.calls.length;
    });
    it('should be refused', () => error!.should.be.instanceOf(PreparedEventBelongsToAnotherSequence));
    it('should not reach the kernel', () => calls.should.equal(0));
});
