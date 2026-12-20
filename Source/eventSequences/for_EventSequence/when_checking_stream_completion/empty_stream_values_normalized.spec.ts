// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { createSequence } from '../given/stream_completion.fixture.js';

chai.should();

describe('when checking completion by stream with blank values', () => {
    it.each([
        ['', 'draft', 'All', 'draft'],
        ['orders', '', 'orders', 'Default'],
        ['', '', 'All', 'Default']
    ])('should normalize stream type %j and identifier %j', async (type, id, expectedType, expectedId) => {
        const { sequence, isStreamScopeCompleted } = createSequence();
        isStreamScopeCompleted.mockResolvedValue({ Data: { IsCompleted: false } });

        await sequence.isStreamCompleted(type, id);

        isStreamScopeCompleted.mock.calls[0][0].should.include({ EventStreamType: expectedType, EventStreamId: expectedId });
    });
});
