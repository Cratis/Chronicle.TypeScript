// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { FederationEnrollments } from '../FederationEnrollments.js';
import type { FederationEnrollmentStatus } from '../index.js';
import { a_kernel_federation_service } from '../for_FederationPolicies/given/a_kernel_federation_service.js';

chai.should();

describe('when reading the status of a kernel that is not enrolled', () => {
    let status: FederationEnrollmentStatus;

    beforeEach(async () => {
        const timestamp = { Value: '2026-12-20T12:34:56Z' };
        const kernel = new a_kernel_federation_service();
        kernel.status = {
            Enrolled: false, Identity: '', Serial: '', NotAfter: timestamp, RenewAfter: timestamp,
            Endpoint: '', AuthorityFingerprint: '', Expired: false, Connected: true, LastExchange: timestamp, LastError: ''
        };
        status = await new FederationEnrollments(async () => kernel.service).getStatus();
    });

    it('should not report a session or certificate times', () => status.should.include({
        enrolled: false, connected: false, notAfter: undefined, renewAfter: undefined, lastExchange: undefined
    }));
});
