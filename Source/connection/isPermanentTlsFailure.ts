// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

const permanentFailures = [
    'self-signed certificate',
    'self signed certificate',
    'unable to verify the first certificate',
    'unable to get local issuer certificate',
    'unable to get issuer certificate',
    'certificate has expired',
    'certificate revoked',
    'err_tls_cert_altname_invalid',
    'err_invalid_arg_',
    'wrong version number'
];

/**
 * Whether a connection attempt failed on something in the TLS setup that trying again does not change, such as a
 * certificate that is not trusted. gRPC reports every failed connection as UNAVAILABLE and keeps the cause only as text.
 * @param error - The failure of the connection attempt.
 */
export function isPermanentTlsFailure(error: unknown): boolean {
    const { code, details } = (error ?? {}) as { code?: number; details?: unknown };
    if (code !== 14 || typeof details !== 'string') return false;
    const text = details.toLowerCase();
    return permanentFailures.some(failure => text.includes(failure));
}
