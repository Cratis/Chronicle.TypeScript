// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ClientError, Status } from 'nice-grpc-common';
import { ClosedStreamScopesNotSupported } from '../../index.js';
import { createSequence } from '../given/stream_completion.fixture.js';

chai.should();

describe('when scoped completion is not implemented by the kernel', () => {
    it('should reject with the typed unsupported error', async () => {
        const { sequence, completeStreamScope } = createSequence();
        completeStreamScope.mockRejectedValue(new ClientError('/sequences/completeStreamScope', Status.UNIMPLEMENTED, 'Not implemented'));

        const error = await sequence.completeStream({ eventSourceId: 'source' }).catch((error: unknown) => error);

        chai.assert.instanceOf(error, ClosedStreamScopesNotSupported);
    });
});
