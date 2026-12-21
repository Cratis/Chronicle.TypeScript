// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FederationDirection } from './FederationDirection.js';

/** The source or target and public event types allowed in one direction. */
export interface FederationPolicyEntry {
    /** The direction of transfer as seen by the accepting kernel. */
    readonly direction: FederationDirection;
    /** The local event store the link addresses. */
    readonly eventStore: string;
    /** The namespace in the local event store the link addresses. */
    readonly namespace: string;
    /** Whether all public event types are allowed. */
    readonly allPublic: boolean;
    /** The explicit list of allowed public event types when not allowing all. */
    readonly eventTypes: readonly string[];
}
