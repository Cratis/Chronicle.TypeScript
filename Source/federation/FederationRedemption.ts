// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The identity the enrolled kernel now holds. */
export interface FederationRedemption {
    /** The issued SPIFFE identity. */
    readonly identity: string;
    /** The certificate serial number. */
    readonly serial: string;
    /** When the certificate expires. */
    readonly notAfter: Date;
    /** The address of the authority that issued the certificate. */
    readonly endpoint: string;
    /** Whether the kernel was already enrolled with this authority. */
    readonly alreadyEnrolled: boolean;
}
