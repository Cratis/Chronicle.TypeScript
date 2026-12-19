// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Guid } from '@cratis/fundamentals';
import type { EventStoreName } from '../EventStoreName.js';
import type { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import type { NamespaceBindingStatus } from './NamespaceBindingStatus.js';

/**
 * An authorized snapshot of an existing namespace. Looking it up never creates or recreates the namespace.
 * Capture it before decision reads; a lookup alone does not bind existing writers or units of work.
 */
export interface NamespaceBinding {
    /** The event store the namespace belongs to. */
    readonly eventStore: EventStoreName;

    /** The canonical namespace name reported by the kernel. */
    readonly namespace: EventStoreNamespaceName;

    /** The kernel-issued identity of the namespace, present only while it is open. */
    readonly incarnation?: Guid;

    /** The durable lifecycle status. */
    readonly status: NamespaceBindingStatus;

    /** The namespace-bound append protocol version. */
    readonly protocolVersion: number;
}
