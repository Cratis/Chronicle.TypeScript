// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid } from '@cratis/fundamentals';
import { beforeEach, chai, describe, it } from 'vitest';
import { toContractsGuid } from '../../connection/Guid.js';
import { NamespaceBindingsNotSupported } from '../NamespaceBindingsNotSupported.js';
import { a_kernel_namespaces_service, incarnation } from './given/a_kernel_namespaces_service.js';

chai.should();

describe('when removing a namespace without an incarnation', () => {
    let kernel: a_kernel_namespaces_service;
    beforeEach(async () => {
        kernel = new a_kernel_namespaces_service();
        await kernel.bindings.remove('tenant-a');
    });

    it('should remove whatever is current', () => kernel.calls.should.deep.equal([{ operation: 'remove', request: { EventStore: 'store', Namespace: 'tenant-a' } }]));
});

describe('when removing a pinned incarnation of a namespace', () => {
    let kernel: a_kernel_namespaces_service;
    beforeEach(async () => {
        kernel = new a_kernel_namespaces_service();
        await kernel.bindings.remove('tenant-a', incarnation.toString());
    });

    it('should remove only that incarnation', () => kernel.calls.should.deep.equal([{
        operation: 'removeIncarnation',
        request: { EventStore: 'store', Namespace: 'tenant-a', Incarnation: toContractsGuid(incarnation) }
    }]));
});

describe('when removing a pinned incarnation on a kernel that cannot check it', () => {
    let kernel: a_kernel_namespaces_service;
    let error: unknown;
    beforeEach(async () => {
        kernel = new a_kernel_namespaces_service();
        kernel.unimplemented = true;
        error = await kernel.bindings.remove('tenant-a', incarnation).catch(caught => caught);
    });

    it('should say bindings are not supported', () => error.should.be.instanceOf(NamespaceBindingsNotSupported));
    it('should never fall back to an unpinned removal', () => kernel.calls.map(call => call.operation).should.deep.equal(['removeIncarnation']));
});

describe('when removing an incarnation that is not a usable Guid', () => {
    const cases: [string, string | Guid][] = [
        ['an empty Guid', Guid.empty],
        ['an empty Guid string', Guid.empty.toString()],
        ['a string that is not a Guid', 'not-a-guid'],
        ['an empty string', '']
    ];

    for (const [reason, value] of cases) {
        it(`should refuse ${reason} without calling the kernel`, async () => {
            const kernel = new a_kernel_namespaces_service();
            const error = await kernel.bindings.remove('tenant-a', value).catch(caught => caught);
            error.should.be.instanceOf(RangeError);
            kernel.calls.should.be.empty;
        });
    }
});
