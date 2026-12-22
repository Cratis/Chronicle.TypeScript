// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The codes Node.js gives a certificate that OpenSSL does not accept. */
const certificateFailures = new Set([
    'CERT_HAS_EXPIRED',
    'CERT_NOT_YET_VALID',
    'CERT_REJECTED',
    'CERT_REVOKED',
    'CERT_SIGNATURE_FAILURE',
    'CERT_UNTRUSTED',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'HOSTNAME_MISMATCH',
    'INVALID_CA',
    'INVALID_PURPOSE',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_GET_ISSUER_CERT',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
]);

/** Prefixes of the codes for a failed TLS handshake, a name mismatch, and options `tls.connect` refuses. */
const setupFailures = ['ERR_SSL_', 'ERR_TLS_', 'ERR_INVALID_ARG_'];

/** A TLS failure with the code Node.js gave it. */
export type TlsFailure = Error & { code: string };

/**
 * Finds a failure of the TLS setup that trying again does not change, such as a certificate that is not trusted. It is
 * recognized by the code Node.js gives it, never by text, which a server can choose.
 * @param error - The error to look in, including the errors that caused it.
 * @returns The failure, or undefined when there is none.
 */
export function permanentTlsFailureIn(error: unknown): TlsFailure | undefined {
    const seen = new Set<unknown>();
    let current = error;
    while (current instanceof Error && !seen.has(current)) {
        seen.add(current);
        const { code, cause, tokenFailure } = current as Error & { code?: unknown; tokenFailure?: unknown };
        if (typeof code === 'string' && isPermanent(code)) return current as TlsFailure;
        current = tokenFailure ?? cause;
    }
    return undefined;
}

function isPermanent(code: string): boolean {
    return certificateFailures.has(code) || setupFailures.some(prefix => code.startsWith(prefix));
}
