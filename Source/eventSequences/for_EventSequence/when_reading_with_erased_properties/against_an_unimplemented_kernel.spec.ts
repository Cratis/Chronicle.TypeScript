// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClientError, Status } from 'nice-grpc-common';
import { chai, describe, it } from 'vitest';
import { EventSequenceNumber, ErasedPropertiesReadsNotSupported } from '../../index.js';
import { createSequence } from '../given/event_sequence_reads.fixture.js';

chai.should();

describe('when reading erased property paths is not implemented by the kernel', () => {
    it('should reject with the typed unsupported error', async () => {
        const { sequence, fromSequenceNumberWithErasedProperties } = createSequence();
        fromSequenceNumberWithErasedProperties.mockRejectedValue(new ClientError('/sequences/fromSequenceNumberWithErasedProperties', Status.UNIMPLEMENTED, 'Not implemented'));
        const error = await sequence.getFromSequenceNumberWithErasedProperties(new EventSequenceNumber(0n)).catch((error: unknown) => error);
        chai.assert.instanceOf(error, ErasedPropertiesReadsNotSupported);
    });
});
