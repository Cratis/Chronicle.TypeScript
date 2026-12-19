// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { NamespaceLifecycleStatus, type NamespaceBindingResponse } from '@cratis/chronicle.contracts';
import { Guid } from '@cratis/fundamentals';
import { ClientError, Status } from 'nice-grpc-common';
import { toContractsGuid } from '../../../connection/Guid.js';
import { EventStoreName } from '../../../EventStoreName.js';
import { NamespaceBindings, type NamespaceBindingsService } from '../../NamespaceBindings.js';

export const incarnation = Guid.parse('6f1d8a52-3c4b-4e1f-9a7d-2b5c8e0f1a3d');

const succeeded = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], ExceptionStackTrace: '', AuthorizationFailureReason: '', CorrelationId: undefined };

export function aBindingResponse(overrides: Partial<NamespaceBindingResponse> = {}): NamespaceBindingResponse {
    return { Namespace: 'tenant-a', Incarnation: toContractsGuid(incarnation), Status: NamespaceLifecycleStatus.Open, ProtocolVersion: 1, ...overrides };
}

/** A kernel namespaces service that records the calls it receives. */
export class a_kernel_namespaces_service {
    readonly calls: { operation: string; request: unknown }[] = [];
    binding: NamespaceBindingResponse | undefined = aBindingResponse();
    unimplemented = false;

    readonly service: NamespaceBindingsService = {
        lookupNamespaceBinding: async request => this.answer('lookup', request, { ...succeeded, Data: this.binding }),
        removeNamespace: async request => this.answer('remove', request, succeeded),
        removeNamespaceIncarnation: async request => this.answer('removeIncarnation', request, succeeded)
    } as NamespaceBindingsService;

    readonly bindings = new NamespaceBindings(new EventStoreName('store'), this.service);

    private answer<T>(operation: string, request: unknown, result: T): T {
        this.calls.push({ operation, request });
        if (this.unimplemented) throw new ClientError(`/Namespaces/${operation}`, Status.UNIMPLEMENTED, '');
        return result;
    }
}
