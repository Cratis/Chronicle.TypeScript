// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { inspect } from 'node:util';
import { beforeEach, chai, describe, it } from 'vitest';
import { FederationEnrollments } from '../FederationEnrollments.js';
import type { FederationEnrollmentCode } from '../index.js';
import { a_kernel_federation_service } from '../for_FederationPolicies/given/a_kernel_federation_service.js';

chai.should();

describe('when creating an enrollment without an instance', () => {
    const code = 'synthetic-enrollment-code';
    const expiresAt = '2026-12-20T12:34:56Z';
    let kernel: a_kernel_federation_service;
    let result: FederationEnrollmentCode;

    beforeEach(async () => {
        kernel = new a_kernel_federation_service();
        kernel.created = { Id: 'first', Code: code, ExpiresAt: { Value: expiresAt } };
        result = await new FederationEnrollments(async () => kernel.service).create('acme');
    });

    it('should let the authority choose the instance', () => kernel.calls.should.deep.equal([{
        operation: 'createFederationEnrollment', request: { Subject: 'acme', Instance: '' }
    }]));

    it('should return the enrollment identifier, handoff code and expiry', () => {
        result.should.include({ id: 'first', code });
        result.expiresAt.should.deep.equal(new Date(expiresAt));
    });

    it.each([String, inspect])('should redact the code in %p output', format => {
        const output = format(result);
        output.should.not.include(code);
        output.should.include('***');
    });
});
