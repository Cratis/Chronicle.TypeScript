// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ClosedStreamDimensions } from '../../../../eventSequences/index.js';
import { jsonSchemaProperty } from '../../../../schemas/index.js';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@eventType('invoice-reopened')
class InvoiceReopened { @jsonSchemaProperty() invoiceId = ''; }

@eventType('invoice-closed')
@closesStream({ dimensions: ClosedStreamDimensions.eventSourceType, eventStreamIdFrom: 'invoiceId', reopenedBy: [InvoiceReopened, InvoiceReopened] })
class InvoiceClosed { @jsonSchemaProperty() invoiceId = ''; }

describe('when the payload supplies the stream identifier', () => {
    it('should add the stream ID dimension and serialize the reopening event type once', async () => {
        const { constraints, register } = constraintRegistration([InvoiceClosed, InvoiceReopened]);

        await constraints.register();

        chai.assert.deepEqual(register.mock.calls[0]?.[0].Constraints[0].ClosesStream, {
            EventTypeIds: ['invoice-closed'], Dimensions: 10, ReopenedBy: ['invoice-reopened'], EventStreamIdFrom: 'invoiceId'
        });
    });
});
