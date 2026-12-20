// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when no event metadata locators are supplied', () => {
    it('should return an empty map without querying the kernel', async () => {
        const { sequence, metadataAt } = createSequence();
        const result = await sequence.getMetadataAt([]);
        result.should.deep.equal(new Map());
        metadataAt.mock.calls.should.be.empty;
    });
});
