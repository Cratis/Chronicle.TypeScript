// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EventSequenceNumber, TooManyEventLocators } from '../../index.js';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when more than 500 event metadata locators are supplied', () => {
    it('should stop at locator 501 and reject without a query, even for duplicates', async () => {
        const { sequence, metadataAt } = createSequence();
        let read = 0;
        function* locators() {
            while (read < 502) {
                read++;
                yield new EventSequenceNumber(0n);
            }
        }
        const error = await sequence.getMetadataAt(locators()).catch((error: unknown) => error);
        chai.assert.instanceOf(error, TooManyEventLocators);
        read.should.equal(501);
        metadataAt.mock.calls.should.be.empty;
    });
});
