// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FederationLinkTraffic } from './FederationLinkTraffic.js';

/** A subject's federation link, as observed by the accepting kernel. */
export interface FederationLinkInformation {
    /** The subject the link belongs to. */
    readonly subject: string;
    /** Whether the subject is connected. */
    readonly connected: boolean;
    /** The time of the most recent activity in either direction. */
    readonly lastActivity?: Date;
    /** Traffic leaving the accepting kernel. */
    readonly outbound: FederationLinkTraffic;
    /** Traffic arriving at the accepting kernel. */
    readonly inbound: FederationLinkTraffic;
    /** The number of times outbound traffic was throttled. */
    readonly throttled: bigint;
    /** The inbound state reported by the kernel, or empty when not applicable. */
    readonly inboundState: string;
    /** The last link failure, scrubbed by the kernel, or empty when there is none. */
    readonly lastError: string;
}
