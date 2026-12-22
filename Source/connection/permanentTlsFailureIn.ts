// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The codes Node.js gives a certificate that OpenSSL or the host name check does not accept. */
const certificateFailures = new Set([
    'CERT_HAS_EXPIRED',
    'CERT_NOT_YET_VALID',
    'CERT_REJECTED',
    'CERT_REVOKED',
    'CERT_SIGNATURE_FAILURE',
    'CERT_UNTRUSTED',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'ERR_TLS_CERT_ALTNAME_FORMAT',
    'ERR_TLS_CERT_ALTNAME_INVALID',
    'HOSTNAME_MISMATCH',
    'INVALID_CA',
    'INVALID_PURPOSE',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_GET_ISSUER_CERT',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
]);

/**
 * The codes for options `tls.connect` refuses, a server that does not speak TLS or a common version of it, and alerts
 * about certificates or parameters. Other alerts, such as an internal error of the server, can pass.
 */
const setupFailure = new RegExp('^ERR_(INVALID_ARG_.*|SSL_(' + [
    'WRONG_VERSION_NUMBER', 'PACKET_LENGTH_TOO_LONG', 'UNSUPPORTED_PROTOCOL', 'NO_PROTOCOLS_AVAILABLE',
    '.*_ALERT_(ACCESS_DENIED|BAD_CERTIFICATE|CERTIFICATE_(EXPIRED|REQUIRED|REVOKED|UNKNOWN)|HANDSHAKE_FAILURE|' +
    'INSUFFICIENT_SECURITY|NO_APPLICATION_PROTOCOL|PROTOCOL_VERSION|UNKNOWN_CA|UNRECOGNIZED_NAME|UNSUPPORTED_CERTIFICATE)'
].join('|') + '))$');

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
        if (isPermanentTlsCode(code)) return current as TlsFailure;
        current = tokenFailure ?? cause;
    }
    return undefined;
}

/**
 * Whether an error code of Node.js names a failure of the TLS setup that trying again does not change.
 * @param code - The code to check.
 */
export function isPermanentTlsCode(code: unknown): code is string {
    return typeof code === 'string' && (certificateFailures.has(code) || setupFailure.test(code));
}
