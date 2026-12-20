// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/index.js';
import type { IUnitOfWorkManager } from '../../../transactions/index.js';
import { CompleteStreamError, EventSequence, EventSequenceId } from '../../index.js';

chai.should();

describe('when completing a stream and the kernel refuses', () => {
    it.each([
        { code: 1, streamType: 'orders', streamId: 'open', error: CompleteStreamError.AlreadyCompleted },
        { code: 2, streamType: 'Default', streamId: '', error: CompleteStreamError.DefaultStreamCannotBeCompleted }
    ])('should map wire error $code to $error', async ({ code, streamType, streamId, error }) => {
        const completeStream = vi.fn().mockResolvedValue({ Response: { IsSuccess: false, SequenceNumber: 0n, Error: code } });
        const connection = { eventSequences: { completeStream } } as unknown as ChronicleConnection;
        const sequence = new EventSequence(EventSequenceId.eventLog, 'store', 'tenant', connection, {} as IUnitOfWorkManager);

        const result = await sequence.completeStream(streamType, streamId);

        result.should.deep.equal({ isSuccess: false, error });
    });
});
