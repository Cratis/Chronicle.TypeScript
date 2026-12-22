// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import * as http from 'http';
import * as https from 'https';
import { ChronicleTlsMaterial } from './ChronicleTlsMaterial.js';

const standardOAuthErrorCodes = new Set([
    'invalid_request', 'invalid_client', 'invalid_grant', 'unauthorized_client', 'unsupported_grant_type', 'invalid_scope'
]);

export class OAuthTokenHttpError extends Error {
    readonly errorCode?: string;

    /**
     * Keeps only the status and a standard OAuth error code: a token endpoint, proxy or gateway can echo
     * request values or internal details in the body, and this error reaches application errors and logs.
     */
    constructor(readonly statusCode: number, body: string) {
        const errorCode = readOAuthErrorCode(body);
        const safeCode = standardOAuthErrorCodes.has(errorCode ?? '') ? errorCode : undefined;
        super(`Token request failed with status ${statusCode}${safeCode !== undefined ? `: ${safeCode}` : ''}`);
        this.name = 'OAuthTokenHttpError';
        this.errorCode = safeCode;
    }
}

function readOAuthErrorCode(body: string): string | undefined {
    try {
        const parsed = JSON.parse(body) as { error?: unknown } | null;
        return typeof parsed?.error === 'string' ? parsed.error : undefined;
    } catch {
        // A proxy may return HTML or plain text instead of an OAuth error response.
        return undefined;
    }
}

/** The shape of a successful OAuth2 token response. */
export interface OAuthTokenResponse {
    access_token: string;

    /** RECOMMENDED but not required by OAuth2, and some servers send it as a string. */
    expires_in?: number | string;
}

/**
 * Requests an access token from an OAuth2 token endpoint using the client credentials flow.
 * @param tokenEndpoint - The token endpoint URL.
 * @param clientId - The client identifier.
 * @param clientSecret - The client secret.
 * @param skipTlsValidation - The effective setting: `true` skips TLS certificate chain validation, `false` requires it.
 * @returns The parsed token response; rejects when the request fails or the response is not a valid token.
 */
export function fetchOAuthAccessToken(
    tokenEndpoint: string,
    clientId: string,
    clientSecret: string,
    skipTlsValidation: boolean,
    tlsMaterial: ChronicleTlsMaterial = ChronicleTlsMaterial.None
): Promise<OAuthTokenResponse> {
    const params = clientCredentialsBody(clientId, clientSecret);

    const body = params.toString();

    return new Promise((resolve, reject) => {
        const url = new URL(tokenEndpoint);
        const isHttps = url.protocol === 'https:';
        const httpModule = isHttps ? https : http;

        const request = httpModule.request(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(body)
            },
            // Chain validation is skipped only when the effective skipTlsValidation is true
            // (an explicit false always requires it), matching the gRPC channel's credentials for the same connection string.
            ...(isHttps && (skipTlsValidation || !tlsMaterial.isEmpty) ? tlsMaterial.connectOptions(skipTlsValidation) : {})
        }, response => {
            let data = '';

            response.on('data', chunk => {
                data += chunk;
            });

            response.on('end', () => {
                if (response.statusCode !== 200) {
                    reject(new OAuthTokenHttpError(response.statusCode ?? 0, data));
                    return;
                }

                try {
                    const tokenResponse = JSON.parse(data) as OAuthTokenResponse | null;
                    if (!isUsableAccessToken(tokenResponse?.access_token)) {
                        // Never quote the value: it may be a token that only fails metadata validation.
                        reject(new Error('Token response did not contain a valid access_token'));
                        return;
                    }

                    resolve(tokenResponse!);
                } catch {
                    // JSON parser errors quote the response, which can include a token.
                    reject(new Error('Token response was not valid JSON'));
                }
            });
        });

        request.on('error', error => {
            reject(toTransportError(error));
        });

        request.write(body);
        request.end();
    });
}

export function clientCredentialsBody(clientId: string, clientSecret: string): URLSearchParams {
    return new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret });
}

/**
 * Whether a token can be sent as gRPC authorization metadata, which requires printable ASCII.
 * @param token - The access token from a token response.
 * @returns True for a nonempty string of printable ASCII characters.
 */
export function isUsableAccessToken(token: unknown): token is string {
    return typeof token === 'string' && /^[\x20-\x7e]+$/.test(token);
}

/**
 * Describes a failed token request without the original error, which can carry received bytes
 * (for example an HTTP parser error's raw packet) into causes, logs and thrown errors.
 * @param error - The request error.
 * @returns An error with the description and the system error code only.
 */
export function toTransportError(error: Error): Error {
    const failure: NodeJS.ErrnoException = new Error(`Token request failed: ${describeRequestError(error)}`);
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== undefined) failure.code = code;
    return failure;
}

/**
 * Describes a request error. Connecting to a host that resolves to several addresses, such as
 * localhost, fails with an AggregateError whose own message is empty.
 * @param error - The request error.
 * @returns A description that names the failure.
 */
export function describeRequestError(error: Error): string {
    const code = (error as NodeJS.ErrnoException).code;
    const inner = error instanceof AggregateError
        ? error.errors.map(item => item instanceof Error ? item.message : String(item)).filter(Boolean).join('; ')
        : '';
    return [error.message, inner, code && !error.message.includes(code) && !inner.includes(code) ? code : '']
        .filter(Boolean)
        .join(' ') || 'unknown error';
}
