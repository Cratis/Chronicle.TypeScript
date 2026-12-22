// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { RejectedChronicleCredentials } from '../../connection/RejectedChronicleCredentials.js';
import { FederationPolicies } from '../FederationPolicies.js';

chai.should();

describe('when the connection rejects the credentials before a federation call', () => {
    const rejected = new RejectedChronicleCredentials('The token endpoint rejected the credentials.');
    let error: unknown;

    beforeEach(async () => {
        const policies = new FederationPolicies(async () => {
            throw rejected;
        });
        error = await policies.getPolicies().catch((caught: unknown) => caught);
    });

    it('should pass the connection error through unchanged', () => (error === rejected).should.be.true);
});
