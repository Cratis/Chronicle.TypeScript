// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@eventType('order-reopened')
class OrderReopened {}

@eventType('order-renewed')
class OrderRenewed {}

@eventType('order-cancelled')
@closesStream({ name: 'end-order', reopenedBy: [OrderReopened], eventSequences: ['event-log', 'outbox'] })
class OrderCancelled {}

@eventType('order-expired')
@closesStream({ name: 'end-order', reopenedBy: [OrderReopened, OrderRenewed], eventSequences: ['outbox', 'archive'] })
class OrderExpired {}

@eventType('order-completed')
@closesStream({ name: 'end-order' })
class OrderCompleted {}

describe('when compatible closing events share an owner name', () => {
    it('should register one closure with distinct closing events, reopening events and sequence IDs', async () => {
        const { constraints, register } = constraintRegistration([OrderCancelled, OrderExpired, OrderReopened, OrderRenewed]);

        await constraints.register();

        const definitions = register.mock.calls[0]?.[0].Constraints;
        chai.assert.lengthOf(definitions ?? [], 1);
        chai.assert.deepEqual(definitions?.[0].EventSequences, ['event-log', 'outbox', 'archive']);
        chai.assert.deepEqual(definitions?.[0].ClosesStream, {
            EventTypeIds: ['order-cancelled', 'order-expired'], Dimensions: 13,
            ReopenedBy: ['order-reopened', 'order-renewed'], EventStreamIdFrom: ''
        });
    });

    it('should apply to every sequence if any declaration names none', async () => {
        const { constraints, register } = constraintRegistration([OrderCancelled, OrderCompleted, OrderReopened]);

        await constraints.register();

        chai.assert.deepEqual(register.mock.calls[0]?.[0].Constraints[0].EventSequences, []);
    });
});
