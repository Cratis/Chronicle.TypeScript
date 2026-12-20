// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream, ClosesStreamConstraintsNotSupported } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

@eventType('task-closed')
@closesStream()
class TaskClosed {}

describe('when registering a closure without an advertised capability', () => {
    it.each(['19.245.0', ''])('should not register after a verified handshake reporting version %j', async version => {
        const { constraints, register } = constraintRegistration([TaskClosed], { version, advertisesCapability: false });

        const error = await constraints.register().catch((error: unknown) => error);

        chai.assert.instanceOf(error, ClosesStreamConstraintsNotSupported);
        chai.assert.isEmpty(register.mock.calls);
    });

    it('should attempt registration if the compatibility check was skipped', async () => {
        const { constraints, register } = constraintRegistration([TaskClosed], { advertisesCapability: false });

        await constraints.register();

        chai.assert.lengthOf(register.mock.calls, 1);
    });
});
