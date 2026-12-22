// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Metadata about a certificate issued by the authority, without certificate or key material. */
export interface FederationCertificateInformation {
    /** The certificate serial number. */
    readonly serial: string;
    /** The enrollment that allowed issuance. */
    readonly enrollmentId: string;
    /** The subject the certificate was issued to. */
    readonly subject: string;
    /** The kernel instance within the subject. */
    readonly instance: string;
    /** The issued SPIFFE identity. */
    readonly identity: string;
    /** When the certificate becomes valid. */
    readonly notBefore: Date;
    /** When the certificate expires. */
    readonly notAfter: Date;
    /** The authority's reason for issuing the certificate. */
    readonly reason: string;
    /** The state of the certificate as reported by the authority. */
    readonly status: string;
}
