// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClientError, Status } from 'nice-grpc-common';
import { chai, describe, it } from 'vitest';
import { EventSequenceNumber, EventMetadataReadsNotSupported } from '../../index.js';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when reading event metadata is not implemented by the kernel', () => {
    it('should reject with the typed unsupported error', async () => {
        const { sequence, metadataAt } = createSequence();
        metadataAt.mockRejectedValue(new ClientError('/sequences/metadataAt', Status.UNIMPLEMENTED, 'Not implemented'));
        const error = await sequence.getMetadataAt(new EventSequenceNumber(0n)).catch((error: unknown) => error);
        chai.assert.instanceOf(error, EventMetadataReadsNotSupported);
    });
});
