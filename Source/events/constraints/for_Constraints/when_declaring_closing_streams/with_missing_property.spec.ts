// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { jsonSchemaProperty } from '../../../../schemas/index.js';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream, PropertyDoesNotExistOnEventType } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@eventType('missing-reopening-id')
class MissingReopeningId { orderId = ''; }

@eventType('valid-closing-id')
@closesStream({ eventStreamIdFrom: 'invoiceId', reopenedBy: [MissingReopeningId] })
class ValidClosingId { @jsonSchemaProperty() invoiceId = ''; }

@eventType('missing-closing-id')
@closesStream({ eventStreamIdFrom: 'invoiceId' })
class MissingClosingId { orderId = ''; }

describe('when a stream identifier property does not exist on the event', () => {
    it.each([
        { eventTypes: [ValidClosingId, MissingReopeningId], missingOn: 'missing-reopening-id' },
        { eventTypes: [MissingClosingId], missingOn: 'missing-closing-id' }
    ])('should reject registration for $missingOn', async ({ eventTypes, missingOn }) => {
        const { constraints, register } = constraintRegistration(eventTypes);

        const error = await constraints.register().catch((error: unknown) => error);

        chai.assert.instanceOf(error, PropertyDoesNotExistOnEventType);
        if (error instanceof PropertyDoesNotExistOnEventType) chai.assert.include(error, { eventType: missingOn, property: 'invoiceId' });
        chai.assert.isEmpty(register.mock.calls);
    });
});
