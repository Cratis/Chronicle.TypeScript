// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { NamespaceLifecycleStatus } from '@cratis/chronicle.contracts';
import { Guid } from '@cratis/fundamentals';
import { beforeEach, chai, describe, it } from 'vitest';
import { toContractsGuid } from '../../connection/Guid.js';
import { EventStoreNamespaceName } from '../../EventStoreNamespaceName.js';
import type { NamespaceBinding } from '../NamespaceBinding.js';
import { NamespaceBindingsNotSupported } from '../NamespaceBindingsNotSupported.js';
import { NamespaceBindingStatus } from '../NamespaceBindingStatus.js';
import { a_kernel_namespaces_service, aBindingResponse, incarnation } from './given/a_kernel_namespaces_service.js';

const should = chai.should();

describe('when looking up the binding of an open namespace', () => {
    let kernel: a_kernel_namespaces_service;
    let binding: NamespaceBinding;
    beforeEach(async () => {
        kernel = new a_kernel_namespaces_service();
        kernel.binding = aBindingResponse({ Namespace: 'Tenant-A' });
        binding = await kernel.bindings.lookup(new EventStoreNamespaceName('tenant-a'));
    });

    it('should ask for the namespace in the event store', () => kernel.calls.should.deep.equal([{ operation: 'lookup', request: { EventStore: 'store', Namespace: 'tenant-a' } }]));
    it('should carry the canonical name', () => binding.namespace.value.should.equal('Tenant-A'));
    it('should carry the incarnation', () => binding.incarnation!.toString().should.equal(incarnation.toString()));
    it('should be open', () => binding.status.should.equal(NamespaceBindingStatus.open));
    it('should carry the protocol version', () => binding.protocolVersion.should.equal(1));
});

describe('when looking up the binding of a namespace being removed', () => {
    let binding: NamespaceBinding;
    beforeEach(async () => {
        const kernel = new a_kernel_namespaces_service();
        kernel.binding = aBindingResponse({ Status: NamespaceLifecycleStatus.Closing });
        binding = await kernel.bindings.lookup('tenant-a');
    });

    it('should be closing', () => binding.status.should.equal(NamespaceBindingStatus.closing));
    it('should not expose an incarnation', () => should.not.exist(binding.incarnation));
});

describe('when looking up a binding the client cannot trust', () => {
    const cases: [string, (kernel: a_kernel_namespaces_service) => void][] = [
        ['the kernel does not serve lookups', kernel => { kernel.unimplemented = true; }],
        ['the kernel answers without a binding', kernel => { kernel.binding = undefined; }],
        ['the protocol version is unknown', kernel => { kernel.binding = aBindingResponse({ ProtocolVersion: 2 }); }],
        ['the status is unknown', kernel => { kernel.binding = aBindingResponse({ Status: 9 as NamespaceLifecycleStatus }); }],
        ['the namespace name is missing', kernel => { kernel.binding = aBindingResponse({ Namespace: '' }); }],
        ['the binding is for another namespace', kernel => { kernel.binding = aBindingResponse({ Namespace: 'tenant-b' }); }],
        ['an open namespace has no incarnation', kernel => { kernel.binding = aBindingResponse({ Incarnation: undefined }); }],
        ['an open namespace has an empty incarnation', kernel => { kernel.binding = aBindingResponse({ Incarnation: toContractsGuid(Guid.empty) }); }]
    ];

    for (const [reason, arrange] of cases) {
        it(`should say bindings are not supported when ${reason}`, async () => {
            const kernel = new a_kernel_namespaces_service();
            arrange(kernel);
            const error = await kernel.bindings.lookup('tenant-a').catch(caught => caught);
            error.should.be.instanceOf(NamespaceBindingsNotSupported);
        });
    }
});

describe('when the binding names a namespace the kernel compares as different', () => {
    it('should say bindings are not supported for the Kelvin sign against k', async () => {
        const kernel = new a_kernel_namespaces_service();
        kernel.binding = aBindingResponse({ Namespace: 'tenant-\u212A' });
        const error = await kernel.bindings.lookup('tenant-k').catch(caught => caught);
        error.should.be.instanceOf(NamespaceBindingsNotSupported);
    });
});
