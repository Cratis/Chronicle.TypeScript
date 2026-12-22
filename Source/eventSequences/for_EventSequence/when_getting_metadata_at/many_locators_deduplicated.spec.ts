// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventMetadataResponse } from '@cratis/chronicle.contracts';
import { chai, describe, it } from 'vitest';
import { EventSequenceNumber } from '../../index.js';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when looking up multiple event metadata locators', () => {
    it('should request each locator once and omit missing events from the bigint-keyed result', async () => {
        const { sequence, metadataAt } = createSequence();
        const existing = 9007199254740993n;
        metadataAt.mockResolvedValue({ Data: [EventMetadataResponse.fromJSON({ SequenceNumber: String(existing) })] });
        const result = await sequence.getMetadataAt([
            new EventSequenceNumber(existing), new EventSequenceNumber(0n), new EventSequenceNumber(existing)
        ].values());
        metadataAt.mock.calls[0][0].SequenceNumbers.should.deep.equal([existing, 0n]);
        [...result].map(([key, metadata]) => [key, metadata.sequenceNumber.value]).should.deep.equal([[existing, existing]]);
    });
});
