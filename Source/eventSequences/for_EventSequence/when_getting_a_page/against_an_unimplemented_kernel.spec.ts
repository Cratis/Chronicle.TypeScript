// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClientError, Status } from 'nice-grpc-common';
import { chai, describe, it } from 'vitest';
import { PagedReadsNotSupported } from '../../index.js';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when reading pages is not implemented by the kernel', () => {
    it('should reject with the typed unsupported error', async () => {
        const { sequence, page } = createSequence();
        page.mockRejectedValue(new ClientError('/sequences/page', Status.UNIMPLEMENTED, 'Not implemented'));
        const error = await sequence.getPage({ count: 1 }).catch((error: unknown) => error);
        chai.assert.instanceOf(error, PagedReadsNotSupported);
    });
});
