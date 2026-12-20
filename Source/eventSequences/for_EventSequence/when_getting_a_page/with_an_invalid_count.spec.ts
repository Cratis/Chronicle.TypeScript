// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when getting a page with an invalid count', () => {
    it.each([0, 1001, 1.5])('should reject %s without querying the kernel', async count => {
        const { sequence, page } = createSequence();
        const error = await sequence.getPage({ count }).catch((error: unknown) => error);
        chai.assert.instanceOf(error, RangeError);
        page.mock.calls.should.be.empty;
    });
});
