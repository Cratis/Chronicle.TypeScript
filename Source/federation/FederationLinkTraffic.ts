// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The traffic observed in one direction of a federation link. */
export interface FederationLinkTraffic {
    /** When a pull or inbound batch was last handled in this direction. */
    readonly lastActivity?: Date;
    /** The number of events transferred. */
    readonly events: bigint;
    /** The number of bytes transferred. */
    readonly bytes: bigint;
    /** The number of events the inbound transfer is behind, when reported. */
    readonly lag?: bigint;
}
