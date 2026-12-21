// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { CompleteStreamError } from '../../index.js';
import { createSequence } from '../given/stream_completion.fixture.js';

chai.should();

describe('when the kernel refuses to complete a stream scope', () => {
    it.each([
        [1, CompleteStreamError.AlreadyCompleted],
        [2, CompleteStreamError.DefaultStreamCannotBeCompleted],
        [3, CompleteStreamError.EmptyScope],
        [4, CompleteStreamError.ExpectedTailMismatch]
    ])('should map wire error %i to %s', async (code, error) => {
        const { sequence, completeStreamScope } = createSequence();
        completeStreamScope.mockResolvedValue({ Response: { IsSuccess: false, SequenceNumber: 0n, Error: code } });

        const result = await sequence.completeStream({});

        result.should.deep.equal({ isSuccess: false, error });
    });
});
