// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ConstraintType } from '@cratis/chronicle.contracts';
import { chai, describe, it } from 'vitest';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream, MissingNameForClosesStreamConstraint } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@eventType('ordered-stream-closed')
class OrderClosed {}

// Calling with just the constructor is the legacy decorator invocation.
closesStream()(OrderClosed);

@eventType('unnamed-closure')
@closesStream({ name: '' })
class UnnamedClosure {}

describe('when declaring a stream closure', () => {
    it('should register the default dimensions under the declaring class name', async () => {
        const { constraints, register } = constraintRegistration([OrderClosed]);

        await constraints.register();

        chai.assert.deepEqual(register.mock.calls[0]?.[0], { EventStore: 'store', Constraints: [{
            Name: 'OrderClosed', Type: ConstraintType.ClosesStream, RemovedWith: [], Definition: undefined, Scope: undefined,
            EventSequences: [], ClosesStream: { EventTypeIds: ['ordered-stream-closed'], Dimensions: 13, ReopenedBy: [], EventStreamIdFrom: '' }
        }] });
    });

    it('should reserve the empty owner name for manual closures', async () => {
        const { constraints } = constraintRegistration([UnnamedClosure]);

        const error = await constraints.register().catch((error: unknown) => error);

        chai.assert.instanceOf(error, MissingNameForClosesStreamConstraint);
    });
});
