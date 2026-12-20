// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EventSequenceNumber } from '../../index.js';
import { createSequence } from '../given/stream_completion.fixture.js';

chai.should();

describe('when completing a stream scope with a zero expected tail', () => {
    it('should reject before sending a request that would drop the tail guard', async () => {
        const { sequence, completeStreamScope } = createSequence();

        const error = await sequence.completeStream({ eventSourceId: 'source' }, EventSequenceNumber.first).catch((error: unknown) => error);

        chai.assert.instanceOf(error, RangeError);
        completeStreamScope.mock.calls.should.be.empty;
    });
});
