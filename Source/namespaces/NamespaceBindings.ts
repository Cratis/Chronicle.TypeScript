// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { NamespaceLifecycleStatus, type NamespacesClient, type NamespaceBindingResponse } from '@cratis/chronicle.contracts';
import { Guid } from '@cratis/fundamentals';
import { ClientError, Status } from 'nice-grpc-common';
import { ensureCommandSuccess, ensureQuerySuccess } from '../connection/callResults.js';
import { fromContractsGuid, toContractsGuid } from '../connection/Guid.js';
import type { EventStoreName } from '../EventStoreName.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import type { NamespaceBinding } from './NamespaceBinding.js';
import { NamespaceBindingsNotSupported } from './NamespaceBindingsNotSupported.js';
import { NamespaceBindingStatus } from './NamespaceBindingStatus.js';

/** The namespace operations the bindings use. */
export type NamespaceBindingsService = Pick<NamespacesClient, 'lookupNamespaceBinding' | 'removeNamespace' | 'removeNamespaceIncarnation'>;

const supportedProtocolVersion = 1;

/** Looks up and removes namespaces of one event store without ever ensuring or recreating a namespace. */
export class NamespaceBindings {
    constructor(private readonly _eventStore: EventStoreName, private readonly _namespaces: NamespaceBindingsService) {}

    /**
     * Looks up an authorized snapshot of a namespace.
     * @param namespace - The namespace to look up.
     * @returns The {@link NamespaceBinding}.
     * @throws {@link NamespaceBindingsNotSupported} when the kernel cannot safely supply a binding.
     */
    async lookup(namespace: string | EventStoreNamespaceName): Promise<NamespaceBinding> {
        const name = nameOf(namespace);
        const response = await whenSupported(() => this._namespaces.lookupNamespaceBinding({
            EventStore: this._eventStore.value,
            Namespace: name
        }));
        return this.toBinding(name, ensureQuerySuccess('look up namespace binding', response) as NamespaceBindingResponse | undefined);
    }

    /**
     * Removes a namespace, or only the given incarnation of it.
     * @param namespace - The namespace to remove.
     * @param incarnation - The incarnation the caller means to remove; omit to remove whatever is current.
     * @throws {@link RangeError} when the incarnation is not a Guid or is empty.
     * @throws {@link NamespaceBindingsNotSupported} when an incarnation is given and the kernel cannot check it. Nothing was removed.
     */
    async remove(namespace: string | EventStoreNamespaceName, incarnation?: string | Guid): Promise<void> {
        const name = nameOf(namespace);
        if (incarnation === undefined) {
            const response = await this._namespaces.removeNamespace({ EventStore: this._eventStore.value, Namespace: name });
            ensureCommandSuccess('remove namespace', response);
            return;
        }

        if (typeof incarnation === 'string' && !Guid.isGuid(incarnation)) throw new RangeError(`The incarnation '${incarnation}' is not a Guid.`);
        const pinned = typeof incarnation === 'string' ? Guid.parse(incarnation) : incarnation;
        const encoded = toContractsGuid(pinned);
        if (encoded.lo === 0n && encoded.hi === 0n) throw new RangeError('The incarnation to remove must not be empty.');

        // The route itself is the guard: a kernel that cannot check the incarnation answers Unimplemented for it, so it
        // never turns into an unpinned removal.
        const response = await whenSupported(() => this._namespaces.removeNamespaceIncarnation({
            EventStore: this._eventStore.value,
            Namespace: name,
            Incarnation: encoded
        }));
        ensureCommandSuccess('remove namespace incarnation', response);
    }

    private toBinding(requested: string, response: NamespaceBindingResponse | undefined): NamespaceBinding {
        if (!response || response.ProtocolVersion !== supportedProtocolVersion || !response.Namespace) throw new NamespaceBindingsNotSupported();
        // A binding for another namespace must never be mistaken for the one asked about; names compare without case.
        if (!equalsOrdinalIgnoreCase(response.Namespace, requested)) throw new NamespaceBindingsNotSupported();
        const status = toStatus(response.Status);
        const incarnation = status === NamespaceBindingStatus.open ? fromContractsGuid(response.Incarnation) : undefined;
        if (incarnation?.equals(Guid.empty)) throw new NamespaceBindingsNotSupported();

        return {
            eventStore: this._eventStore,
            namespace: new EventStoreNamespaceName(response.Namespace),
            ...(incarnation ? { incarnation } : {}),
            status,
            protocolVersion: response.ProtocolVersion
        };
    }
}

/** Compares like .NET StringComparison.OrdinalIgnoreCase, the kernel's comparison: per UTF-16 unit, simple uppercase mapping. */
function equalsOrdinalIgnoreCase(first: string, second: string): boolean {
    if (first.length !== second.length) return false;
    for (let index = 0; index < first.length; index++) {
        if (upper(first[index]) !== upper(second[index])) return false;
    }
    return true;
}

function upper(unit: string): string {
    const mapped = unit.toUpperCase();
    return mapped.length === 1 ? mapped : unit;
}

function nameOf(namespace: string | EventStoreNamespaceName): string {
    return typeof namespace === 'string' ? namespace : namespace.value;
}

function toStatus(status: NamespaceLifecycleStatus | undefined): NamespaceBindingStatus {
    switch (status) {
        case NamespaceLifecycleStatus.Preparing: return NamespaceBindingStatus.preparing;
        case NamespaceLifecycleStatus.Open: return NamespaceBindingStatus.open;
        case NamespaceLifecycleStatus.Closing: return NamespaceBindingStatus.closing;
        case NamespaceLifecycleStatus.Removed: return NamespaceBindingStatus.removed;
        case NamespaceLifecycleStatus.RecoveryRequired: return NamespaceBindingStatus.recoveryRequired;
        default: throw new NamespaceBindingsNotSupported();
    }
}

async function whenSupported<T>(call: () => Promise<T>): Promise<T> {
    try {
        return await call();
    } catch (error) {
        if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new NamespaceBindingsNotSupported();
        throw error;
    }
}
