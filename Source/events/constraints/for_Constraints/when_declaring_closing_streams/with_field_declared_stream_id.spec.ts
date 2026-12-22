// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@eventType('order-reopened')
class OrderReopened { @field(String) orderNumber!: string; }

@eventType('order-closed')
@closesStream({ eventStreamIdFrom: 'orderNumber', reopenedBy: [OrderReopened] })
class OrderClosed { @field(String) orderNumber!: string; }

describe('when the stream identifier property is declared with @field', () => {
    it('should register the closing constraint with the property', async () => {
        const { constraints, register } = constraintRegistration([OrderClosed, OrderReopened]);

        await constraints.register();

        chai.assert.deepEqual(register.mock.calls[0]?.[0].Constraints[0].ClosesStream, {
            EventTypeIds: ['order-closed'], Dimensions: 13, ReopenedBy: ['order-reopened'], EventStreamIdFrom: 'orderNumber'
        });
    });
});
