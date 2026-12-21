// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { ChronicleClient, ChronicleOptions, FederationDirection } from '../../index.js';
import { a_kernel_federation_service } from './given/a_kernel_federation_service.js';

chai.should();

let kernel: a_kernel_federation_service;
vi.mock('../../connection/ChronicleConnection.js', () => ({
    ChronicleConnection: class {
        resetChannel() { return Promise.resolve(); }
        connect() { return Promise.resolve(); }
        disconnect() {}
        server = { getVersionInfo: () => Promise.resolve() };
        get federation() { return kernel.service; }
    }
}));

describe('when the kernel refuses a policy change', () => {
    let client: ChronicleClient;
    let failure: unknown;
    beforeEach(async () => {
        kernel = new a_kernel_federation_service();
        kernel.refused = true;
        client = new ChronicleClient(ChronicleOptions.forShortLivedProcess('chronicle://localhost:35000', { discoveryPatterns: [] }));
        failure = await Promise.resolve().then(() => client.federationPolicies.set('acme', {
            direction: FederationDirection.AcceptorInbound,
            eventStore: 'store',
            namespace: 'acme',
            allPublic: false,
            eventTypes: ['OrderPlaced']
        })).catch((error: unknown) => error);
    });

    afterEach(() => client.dispose());

    it('should surface the kernel refusal as a failed Chronicle call', () => {
        (failure as Error).name.should.equal('ChronicleCallFailed');
        (failure as Error).message.should.include('Subject is unknown');
    });

    it('should submit the policy change only once', () => kernel.calls.should.deep.equal([{
        operation: 'setFederationPolicy',
        request: {
            Subject: 'acme',
            Direction: FederationDirection.AcceptorInbound,
            EventStore: 'store',
            Namespace: 'acme',
            AllPublic: false,
            EventTypes: ['OrderPlaced']
        }
    }]));
});
