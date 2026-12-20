// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EventScenario, UnsupportedEventSequenceOperation } from '../../../../testing/index.js';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@closesStream({ name: 'standard-closure', eventSequences: ['event-log'] })
@eventType('standard-shipment-closed')
class ShipmentClosed {}

describe('when registering a standard closesStream class decorator', () => {
    it('should register the decorated event type with the requested owner and sequences', async () => {
        const { constraints, register } = constraintRegistration([ShipmentClosed]);

        await constraints.register();

        const definition = register.mock.calls[0]?.[0].Constraints[0];
        chai.assert.deepEqual({ name: definition?.Name, sequences: definition?.EventSequences, events: definition?.ClosesStream?.EventTypeIds }, {
            name: 'standard-closure', sequences: ['event-log'], events: ['standard-shipment-closed']
        });
    });

    it('should refuse kernel-free scenarios rather than omit the closure', () => {
        chai.assert.throws(() => new EventScenario({ artifacts: { eventTypes: [ShipmentClosed] } }), UnsupportedEventSequenceOperation);
    });
});
