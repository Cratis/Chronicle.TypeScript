// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { FastForwardOutcome } from '../FastForwardOutcome.js';
import type { FastForwardResult } from '../FastForwardResult.js';
import { observer_operations } from './given/observer_operations.js';

chai.should();

describe('when fast forwarding an observer', () => {
    let context: observer_operations;
    let result: FastForwardResult;
    beforeEach(async () => {
        context = new observer_operations();
        result = await context.operations.fastForward('obs', 'custom');
    });
    it('should target the observer on its own event sequence', () =>
        context.fastForward.mock.calls[0][0].should.deep.equal({ EventStore: 'store', Namespace: 'tenant', ObserverId: 'obs', EventSequenceId: 'custom' }));
    it('should report what the kernel did and where the observer is now', () => {
        result.outcome.should.equal(FastForwardOutcome.FastForwarded);
        result.previousNextEventSequenceNumber.value.should.equal(3n);
        result.nextEventSequenceNumber.value.should.equal(10n);
    });
});
