// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { FederationDirection as KernelDirection, FederationPolicyStatus as KernelStatus } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it } from 'vitest';
import { FederationPolicies } from '../FederationPolicies.js';
import { FederationDirection, FederationPolicyStatus, type FederationPolicyInformation } from '../index.js';
import { a_kernel_federation_service } from './given/a_kernel_federation_service.js';

chai.should();

describe('when reading federation policies', () => {
    let policies: FederationPolicyInformation[];

    beforeEach(async () => {
        const kernel = new a_kernel_federation_service();
        kernel.policies = [{
            Subject: 'acme', Status: KernelStatus.Suspended, ChangedBy: 'operator', Entries: [{
                Direction: KernelDirection.AcceptorInbound, EventStore: 'store', Namespace: 'acme',
                AllPublic: false, EventTypes: ['OrderPlaced']
            }]
        }];
        policies = await new FederationPolicies(async () => kernel.service).getPolicies();
    });

    it('should expose the policy status, direction and allowed events', () => policies.should.deep.equal([{
        subject: 'acme', status: FederationPolicyStatus.Suspended, changedBy: 'operator', entries: [{
            direction: FederationDirection.AcceptorInbound, eventStore: 'store', namespace: 'acme',
            allPublic: false, eventTypes: ['OrderPlaced']
        }]
    }]));
});
