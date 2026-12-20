// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { chai, describe, it } from 'vitest';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream, PropertyDoesNotExistOnEventType } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

class InvoiceReference { @field(String) id!: string; }
class InvoiceNumber { @field(String) number!: string; }

@eventType('invoice-reopened')
class InvoiceReopened { @field(InvoiceReference) invoice!: InvoiceReference; }

@eventType('invoice-paid')
class InvoicePaid { @field(InvoiceNumber) invoice!: InvoiceNumber; }

@eventType('invoice-closed')
@closesStream({ eventStreamIdFrom: 'invoice.id', reopenedBy: [InvoiceReopened] })
class InvoiceClosed { @field(InvoiceReference) invoice!: InvoiceReference; }

@eventType('invoice-voided')
@closesStream({ eventStreamIdFrom: 'invoice.id', reopenedBy: [InvoicePaid] })
class InvoiceVoided { @field(InvoiceReference) invoice!: InvoiceReference; }

@eventType('invoice-cancelled')
@closesStream({ eventStreamIdFrom: 'invoice.id', reopenedBy: [InvoiceReopened] })
class InvoiceCancelled { @field(InvoiceNumber) invoice!: InvoiceNumber; }

@eventType('invoice-refunded')
class InvoiceRefunded { @field(Array, { genericArguments: [InvoiceReference] }) invoice!: InvoiceReference[]; }

@eventType('invoice-written-off')
@closesStream({ eventStreamIdFrom: 'invoice.id', reopenedBy: [InvoiceReopened] })
class InvoiceWrittenOff { @field(Array, { genericArguments: [InvoiceReference] }) invoice!: InvoiceReference[]; }

@eventType('invoice-settled')
@closesStream({ eventStreamIdFrom: 'invoice.id', reopenedBy: [InvoiceRefunded] })
class InvoiceSettled { @field(InvoiceReference) invoice!: InvoiceReference; }

describe('when a nested payload property supplies the stream identifier', () => {
    it('should register the path shared by the closing and reopening events', async () => {
        const { constraints, register } = constraintRegistration([InvoiceClosed, InvoiceReopened]);

        await constraints.register();

        chai.assert.deepEqual(register.mock.calls[0]?.[0].Constraints[0].ClosesStream, {
            EventTypeIds: ['invoice-closed'], Dimensions: 13, ReopenedBy: ['invoice-reopened'], EventStreamIdFrom: 'invoice.id'
        });
    });

    it.each([
        { eventTypes: [InvoiceCancelled, InvoiceReopened], missingOn: 'invoice-cancelled' },
        { eventTypes: [InvoiceVoided, InvoicePaid], missingOn: 'invoice-paid' },
        { eventTypes: [InvoiceWrittenOff, InvoiceReopened], missingOn: 'invoice-written-off' },
        { eventTypes: [InvoiceSettled, InvoiceRefunded], missingOn: 'invoice-refunded' }
    ])('should reject registration when the nested path cannot be resolved on $missingOn', async ({ eventTypes, missingOn }) => {
        const { constraints, register } = constraintRegistration(eventTypes);

        const error = await constraints.register().catch((error: unknown) => error);

        chai.assert.instanceOf(error, PropertyDoesNotExistOnEventType);
        chai.assert.include(error, { eventType: missingOn, property: 'invoice.id' });
        chai.assert.isEmpty(register.mock.calls);
    });
});
