// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { field } from '@cratis/fundamentals';
import { eventType, getEventTypeJsonSchemaFor } from '../../../eventTypeDecorator.js';
import { closesStream } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

let constructions = 0;

@eventType('shipment-closed')
@closesStream({ eventStreamIdFrom: 'shipmentNumber' })
class ShipmentClosed {
    @field(String) shipmentNumber!: string;

    constructor() {
        constructions++;
    }
}

describe('when validating the stream identifier property after the event schema is resolved', () => {
    it('should not construct the event type again', async () => {
        getEventTypeJsonSchemaFor(ShipmentClosed);
        const { constraints, register } = constraintRegistration([ShipmentClosed]);
        const before = constructions;

        await constraints.register();

        chai.assert.equal(constructions, before);
        chai.assert.lengthOf(register.mock.calls, 1);
    });
});
