// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { EventSequenceId } from '../index.js';

describe('when selecting the outbox event sequence', () => {
    it('should use the kernel outbox identifier', () => {
        expect(EventSequenceId.outbox?.value).toBe('outbox');
    });
});
