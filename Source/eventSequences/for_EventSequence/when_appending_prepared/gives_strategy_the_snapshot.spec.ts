// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it, vi } from 'vitest';
import { a_prepared_sequence, PreparedOrder } from '../given_a_prepared_sequence.fixture.js';

chai.should();

describe('when the original event changes after preparing and a custom strategy guards the append', () => {
    let seen: string[];
    beforeEach(async () => {
        const strategy = vi.fn().mockReturnValue(undefined);
        const { sequence } = a_prepared_sequence([], undefined, strategy);
        const event = new PreparedOrder('captured');
        const prepared = await sequence.prepare(event);
        event.value = 'edited';
        await sequence.appendPrepared('source', prepared);
        seen = strategy.mock.calls.map(call => (call[0].events[0].event as PreparedOrder).value);
    });
    it('should give the strategy the captured content', () => seen.should.deep.equal(['captured']));
});
