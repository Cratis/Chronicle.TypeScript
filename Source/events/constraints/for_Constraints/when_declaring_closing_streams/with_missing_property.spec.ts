// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { jsonSchemaProperty } from '../../../../schemas/index.js';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream, PropertyDoesNotExistOnEventType } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@eventType('invoice-reopened')
class InvoiceReopened { orderId = ''; }

@eventType('invoice-closed')
@closesStream({ eventStreamIdFrom: 'invoiceId', reopenedBy: [InvoiceReopened] })
class InvoiceClosed { @jsonSchemaProperty() invoiceId = ''; }

@eventType('invoice-expired')
@closesStream({ eventStreamIdFrom: 'invoiceId' })
class InvoiceExpired { orderId = ''; }

describe('when a stream identifier property does not exist on the event', () => {
    it.each([
        { eventTypes: [InvoiceClosed, InvoiceReopened], missingOn: 'invoice-reopened' },
        { eventTypes: [InvoiceExpired], missingOn: 'invoice-expired' }
    ])('should reject registration for $missingOn', async ({ eventTypes, missingOn }) => {
        const { constraints, register } = constraintRegistration(eventTypes);

        const error = await constraints.register().catch((error: unknown) => error);

        chai.assert.instanceOf(error, PropertyDoesNotExistOnEventType);
        if (error instanceof PropertyDoesNotExistOnEventType) chai.assert.include(error, { eventType: missingOn, property: 'invoiceId' });
        chai.assert.isEmpty(register.mock.calls);
    });
});
