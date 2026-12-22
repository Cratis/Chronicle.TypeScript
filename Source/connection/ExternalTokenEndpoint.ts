// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import * as https from 'node:https';
import type { ChronicleAuthenticationOptions } from '../ChronicleAuthenticationOptions.js';
import { clientCredentialsBody, isUsableAccessToken, OAuthTokenHttpError, toTransportError, type OAuthTokenResponse } from './fetchOAuthAccessToken.js';
import { permanentTlsFailureIn } from './permanentTlsFailureIn.js';

const DISCOVERY_TIMEOUT_MS = 15_000;
const TOKEN_TIMEOUT_MS = 100_000;

export type ExternalTokenEndpoint = {
    readonly scope?: string;
    resolve(): Promise<{ url: URL; useBasic: boolean }>;
};

/** Resolves an explicit endpoint or lazily discovers and caches the authority's token endpoint. */
export function externalTokenEndpoint(options: ChronicleAuthenticationOptions = {}): ExternalTokenEndpoint | undefined {
    const authority = parseExternalUrl(options.authority, 'authentication.authority');
    const tokenEndpoint = parseExternalUrl(options.tokenEndpoint, 'authentication.tokenEndpoint');
    const { scope, tokenEndpointAuthMethod } = options;
    validateAuthMethodOverride(tokenEndpointAuthMethod, tokenEndpoint ?? authority);
    if (tokenEndpoint) return { scope, resolve: async () => ({ url: tokenEndpoint, useBasic: tokenEndpointAuthMethod === 'client_secret_basic' }) };
    if (authority) return { scope, resolve: discoveryResolver(authority, tokenEndpointAuthMethod) };
    if (scope?.trim()) throw new TypeError('authentication.scope requires authentication.authority or authentication.tokenEndpoint');
    return undefined;
}

function validateAuthMethodOverride(method: unknown, externalUrl: URL | undefined): void {
    if (method === undefined) return;
    if (!externalUrl) throw new TypeError('authentication.tokenEndpointAuthMethod requires authentication.authority or authentication.tokenEndpoint');
    if (method !== 'client_secret_basic' && method !== 'client_secret_post') {
        throw new TypeError('authentication.tokenEndpointAuthMethod must be client_secret_basic or client_secret_post');
    }
}

function discoveryResolver(authority: URL, override: ChronicleAuthenticationOptions['tokenEndpointAuthMethod']): ExternalTokenEndpoint['resolve'] {
    let resolved: ReturnType<ExternalTokenEndpoint['resolve']> | undefined;
    return () => resolved ??= discoverTokenEndpoint(authority, override).catch(error => {
        resolved = undefined;
        throw error;
    });
}

function parseExternalUrl(value: string | undefined, source: string): URL | undefined {
    const input = value?.trim();
    if (!input) return undefined;
    const url = tryParseAbsoluteHttpsUrl(input);
    if (!url) throw new TypeError(`${source} must be an absolute HTTPS URL without user info`);
    return url;
}

function tryParseAbsoluteHttpsUrl(input: string): URL | undefined {
    if (!/^https:\/\/[^/?#\\\s]/i.test(input)) return undefined;
    try {
        const url = new URL(input);
        return url.username || url.password ? undefined : url;
    } catch {
        // Node's URL error retains the input, which may contain credentials.
        return undefined;
    }
}

async function discoverTokenEndpoint(authority: URL, override: ChronicleAuthenticationOptions['tokenEndpointAuthMethod']) {
    const discoveryUrl = new URL(authority);
    discoveryUrl.pathname = `${authority.pathname.replace(/\/+$/, '')}/.well-known/openid-configuration`;
    discoveryUrl.hash = '';
    const { statusCode, data } = await requestExternalOAuth(discoveryUrl, DISCOVERY_TIMEOUT_MS);
    if (!isSuccess(statusCode)) throw new Error(`OAuth2 authority discovery returned HTTP status ${statusCode}`);
    const endpoint = parseDiscoveryDocument(data);
    if (!endpoint) throw new Error('OAuth2 authority discovery must return an absolute HTTPS token_endpoint without user info');
    const { url, supportedMethods } = endpoint;
    return { url, useBasic: override === undefined ? prefersBasic(supportedMethods) : override === 'client_secret_basic' };
}

function parseDiscoveryDocument(data: string) {
    try {
        const metadata = JSON.parse(data) as { token_endpoint?: unknown; token_endpoint_auth_methods_supported?: unknown } | null;
        const value = metadata?.token_endpoint;
        const url = typeof value === 'string' ? tryParseAbsoluteHttpsUrl(value.trim()) : undefined;
        return url ? { url, supportedMethods: metadata?.token_endpoint_auth_methods_supported } : undefined;
    } catch {
        // Do not retain any part of the discovery document in diagnostics.
        return undefined;
    }
}

function prefersBasic(supportedMethods: unknown): boolean {
    if (supportedMethods === undefined) return false;
    if (Array.isArray(supportedMethods)) {
        if (supportedMethods.includes('client_secret_post')) return false;
        if (supportedMethods.includes('client_secret_basic')) return true;
    }
    throw new Error('OAuth2 authority discovery did not advertise a supported client secret authentication method');
}

export async function fetchExternalOAuthAccessToken(endpoint: ExternalTokenEndpoint, clientId: string, clientSecret: string): Promise<OAuthTokenResponse> {
    const { url, useBasic } = await endpoint.resolve();
    const params = useBasic ? new URLSearchParams({ grant_type: 'client_credentials' }) : clientCredentialsBody(clientId, clientSecret);
    if (endpoint.scope?.trim()) params.append('scope', endpoint.scope);
    const authorization = useBasic ? basicAuthorization(clientId, clientSecret) : undefined;
    const { statusCode, data } = await requestExternalOAuth(url, TOKEN_TIMEOUT_MS, params.toString(), authorization);
    if (!isSuccess(statusCode)) throw new OAuthTokenHttpError(statusCode, data);
    return parseTokenResponse(data);
}

function basicAuthorization(clientId: string, clientSecret: string): string {
    // RFC 6749 §2.3.1 uses form encoding on each credential before joining them with a colon.
    const formEncode = (value: string) => new URLSearchParams([['', value]]).toString().slice(1);
    return `Basic ${Buffer.from(`${formEncode(clientId)}:${formEncode(clientSecret)}`).toString('base64')}`;
}

function parseTokenResponse(data: string): OAuthTokenResponse {
    try {
        const response = JSON.parse(data) as OAuthTokenResponse | null;
        // gRPC authorization metadata requires printable ASCII.
        if (isUsableAccessToken(response?.access_token)) return response!;
    } catch {
        // JSON parser errors can quote the response, including tokens.
    }
    throw new Error('External OAuth2 token response did not contain a valid access_token');
}

function isSuccess(statusCode: number): boolean {
    return statusCode >= 200 && statusCode < 300;
}

type ExternalOAuthResponse = { statusCode: number; data: string };

function requestExternalOAuth(url: URL, timeoutMs: number, body?: string, authorization?: string): Promise<ExternalOAuthResponse> {
    return new Promise<ExternalOAuthResponse>((resolve, reject) => {
        const request = https.request(url, secureRequestOptions(timeoutMs, body, authorization), response => {
            let data = '';
            response.setEncoding('utf8');
            response.on('error', error => reject(toTransportError(error)));
            response.on('data', chunk => data += chunk);
            response.on('end', () => resolve({ statusCode: response.statusCode ?? 0, data }));
        });
        request.on('error', error => reject(toTransportError(error)));
        request.end(body);
    }).catch((error: unknown) => {
        // Transport errors may contain the URL or other request data. Only the code of a TLS failure is kept.
        const failure = permanentTlsFailureIn(error);
        throw Object.assign(new Error('External OAuth2 HTTPS request failed'), failure && { code: failure.code });
    });
}

function secureRequestOptions(timeoutMs: number, body?: string, authorization?: string): https.RequestOptions {
    const tls = { rejectUnauthorized: true, signal: AbortSignal.timeout(timeoutMs) };
    if (body === undefined) return { ...tls, method: 'GET' };
    return {
        ...tls,
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body),
            ...(authorization === undefined ? {} : { Authorization: authorization })
        }
    };
}
