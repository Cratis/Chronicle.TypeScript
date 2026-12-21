// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The enrollment and authority session of the connected kernel. */
export interface FederationEnrollmentStatus {
    /** Whether the kernel holds an enrolled identity. */
    readonly enrolled: boolean;
    /** The enrolled SPIFFE identity, if any. */
    readonly identity: string;
    /** The current certificate serial number, if any. */
    readonly serial: string;
    /** When the current certificate expires. */
    readonly notAfter?: Date;
    /** When the kernel can renew the current certificate. */
    readonly renewAfter?: Date;
    /** The authority endpoint for this enrollment. */
    readonly endpoint: string;
    /** The fingerprint of the authority for this enrollment. */
    readonly authorityFingerprint: string;
    /** Whether the current certificate has expired. */
    readonly expired: boolean;
    /** Whether the enrolled kernel has an active authority session. */
    readonly connected: boolean;
    /** The last successful pull, inbound delivery or renewal. */
    readonly lastExchange?: Date;
    /** The last session failure, scrubbed by the kernel, or empty when there is none. */
    readonly lastError: string;
}
