// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { chai, describe, it } from 'vitest';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream, TypeIsNotAnEventType } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

class ShipmentReopened {}

@eventType('shipment-resumed')
class ShipmentResumed {}

@eventType('shipment-closed')
@closesStream({ reopenedBy: [ShipmentReopened] })
class ShipmentClosed {}

@eventType('shipment-cancelled')
@closesStream({ reopenedBy: [ShipmentResumed] })
class ShipmentCancelled {}

@eventType('shipment-returned')
@closesStream({ eventStreamIdFrom: 'shipmentNumber', reopenedBy: [ShipmentReopened] })
class ShipmentReturned { @field(String) shipmentNumber!: string; }

describe('when a reopening type is not a registered event type', () => {
    it.each([
        { reason: 'the reopening class is undecorated', eventTypes: [ShipmentClosed, ShipmentReopened], reopening: ShipmentReopened },
        { reason: 'the reopening event was not discovered', eventTypes: [ShipmentCancelled], reopening: ShipmentResumed },
        { reason: 'a payload path is used but the reopening class is undecorated', eventTypes: [ShipmentReturned, ShipmentReopened], reopening: ShipmentReopened }
    ])('should reject registration when $reason', async ({ eventTypes, reopening }) => {
        const { constraints, register } = constraintRegistration(eventTypes);

        const error = await constraints.register().catch((error: unknown) => error);

        chai.assert.instanceOf(error, TypeIsNotAnEventType);
        chai.assert.propertyVal(error, 'type', reopening);
        chai.assert.isEmpty(register.mock.calls);
    });
});
