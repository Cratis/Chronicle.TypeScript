// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { IdentityManager } from '../IdentityManager.js';

chai.should();

describe('when the kernel refuses a rename', () => {
    let failure: unknown;

    beforeEach(async () => {
        const connection = {
            identities: {
                renameIdentity: () => Promise.resolve({
                    IsAuthorized: true,
                    ValidationResults: [{ Message: 'Name is required', Members: ['Name'] }],
                    ExceptionMessages: [],
                    ExceptionStackTrace: '',
                    AuthorizationFailureReason: ''
                })
            }
        } as unknown as ChronicleConnection;

        failure = await new IdentityManager('store', 'acme', connection).rename('subject', '').catch((error: unknown) => error);
    });

    it('should fail as a refused Chronicle call', () => (failure as Error).should.have.property('name', 'ChronicleCallFailed'));
    it('should include the reason from the kernel', () => (failure as Error).message.should.include('Name is required'));
});
