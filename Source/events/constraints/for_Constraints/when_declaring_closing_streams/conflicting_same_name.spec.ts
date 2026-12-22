// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ClosedStreamDimensions } from '../../../../eventSequences/index.js';
import { jsonSchemaProperty } from '../../../../schemas/index.js';
import { eventType } from '../../../eventTypeDecorator.js';
import { closesStream, ConflictingClosesStreamDeclarations, unique } from '../../index.js';
import { constraintRegistration } from './given/constraint_registration.js';

const name = 'end-approval';

@eventType('approval-closed')
@closesStream({ name, eventStreamIdFrom: 'id' })
class ApprovalClosed { @jsonSchemaProperty() id = ''; }

@eventType('approval-expired')
@closesStream({ name, dimensions: ClosedStreamDimensions.eventSourceType, eventStreamIdFrom: 'id' })
class ApprovalExpired { @jsonSchemaProperty() id = ''; }

@eventType('approval-rejected')
@closesStream({ name, eventStreamIdFrom: 'requestId' })
class ApprovalRejected { @jsonSchemaProperty() requestId = ''; }

@eventType('approval-started')
@unique({ name })
class ApprovalStarted {}

describe('when an owner name is shared by incompatible constraints', () => {
    it.each([
        { other: ApprovalExpired, conflict: 'dimensions' },
        { other: ApprovalRejected, conflict: 'identifier property' },
        { other: ApprovalStarted, conflict: 'constraint kind' }
    ])('should reject registration for conflicting $conflict', async ({ other }) => {
        const { constraints, register } = constraintRegistration([ApprovalClosed, other]);

        const error = await constraints.register().catch((error: unknown) => error);

        chai.assert.instanceOf(error, ConflictingClosesStreamDeclarations);
        chai.assert.isEmpty(register.mock.calls);
    });
});
