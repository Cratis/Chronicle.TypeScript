// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ChronicleCallFailed } from '../../../connection/callResults.js';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when the kernel refuses a page request', () => {
    it('should reject instead of returning an empty page', async () => {
        const { sequence, page } = createSequence();
        page.mockResolvedValue({ ValidationResults: [{ Message: 'InvalidEventSequencePage', Members: [] }] });
        const error = await sequence.getPage({ count: 1 }).catch((error: unknown) => error);
        chai.assert.instanceOf(error, ChronicleCallFailed);
    });
});
