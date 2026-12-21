// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FederationSubjectLinkResponse } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it } from 'vitest';
import { FederationPolicies } from '../FederationPolicies.js';
import { a_kernel_federation_service } from './given/a_kernel_federation_service.js';

const should = chai.should();

describe('when reading link status', () => {
    let policies: FederationPolicies;
    const lag = 9_007_199_254_740_993n;

    beforeEach(() => {
        const kernel = new a_kernel_federation_service();
        const link: FederationSubjectLinkResponse = {
            Subject: 'acme', Connected: true, LastActivity: undefined, OutboundLastPull: undefined,
            OutboundEvents: 10n, OutboundBytes: 4096n, OutboundThrottled: 0n, InboundState: '',
            InboundLastReceived: undefined, InboundEvents: 0n, InboundBytes: 0n, InboundLag: lag, LastError: ''
        };
        kernel.links = [link, { ...link, Subject: 'partner', InboundState: 'Receiving' }];
        policies = new FederationPolicies(async () => kernel.service);
    });

    it('should report exact lag only for inbound traffic with a state', async () => {
        const links = await policies.getLinks();
        links.map(link => [link.inbound.lag, link.outbound.lag]).should.deep.equal([
            [undefined, undefined], [lag, undefined]
        ]);
    });

    it('should match a link subject case-sensitively', async () => {
        should.not.exist(await policies.getLink('ACME'));
        (await policies.getLink('acme'))!.subject.should.equal('acme');
    });
});
