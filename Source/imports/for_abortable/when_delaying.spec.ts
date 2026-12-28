// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { getEventListeners } from 'node:events';
import { chai, describe, it } from 'vitest';
import { delay } from '../abortable.js';

chai.should();

describe('when delaying repeatedly with the same signal', () => {
    it('should leave no abort listeners behind', async () => {
        const { signal } = new AbortController();
        await delay(0, signal);
        await delay(0, signal);
        getEventListeners(signal, 'abort').length.should.equal(0);
    });
});
