// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { UnknownCompleteStreamError } from '../../index.js';
import { createSequence } from '../given/stream_completion.fixture.js';

chai.should();

describe('when completing a stream scope returns an unknown error code', () => {
    it.each([0, -1])('should report the unknown code %i', async code => {
        const { sequence, completeStreamScope } = createSequence();
        completeStreamScope.mockResolvedValue({ Response: { IsSuccess: false, SequenceNumber: 0n, Error: code } });

        const error = await sequence.completeStream({ eventSourceId: 'source' }).catch((error: unknown) => error);

        chai.assert.instanceOf(error, UnknownCompleteStreamError);
        if (error instanceof UnknownCompleteStreamError) error.code.should.equal(code);
    });
});
