// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import * as https from 'node:https';
import type { ChronicleAuthenticationOptions } from '../ChronicleAuthenticationOptions.js';
import { clientCredentialsBody, OAuthTokenHttpError, type OAuthTokenResponse } from './fetchOAuthAccessToken.js';

const DISCOVERY_TIMEOUT_MS = 15_000;
const TOKEN_TIMEOUT_MS = 100_000;

export type ExternalTokenEndpoint = {
    readonly scope?: string;
    resolve(): Promise<URL>;
};

/** Resolves an explicit endpoint or lazily discovers and caches the authority's token endpoint. */
export function externalTokenEndpoint(options: ChronicleAuthenticationOptions = {}): ExternalTokenEndpoint | undefined {
    const authority = parseExternalUrl(options.authority, 'authentication.authority');
    const tokenEndpoint = parseExternalUrl(options.tokenEndpoint, 'authentication.tokenEndpoint');
    const { scope } = options;
    if (tokenEndpoint) return { scope, resolve: async () => tokenEndpoint };
    if (authority) return { scope, resolve: discoveryResolver(authority) };
    if (scope?.trim()) throw new TypeError('authentication.scope requires authentication.authority or authentication.tokenEndpoint');
    return undefined;
}

function discoveryResolver(authority: URL): () => Promise<URL> {
    let resolved: Promise<URL> | undefined;
    return () => resolved ??= discoverTokenEndpoint(authority).catch(error => {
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

async function discoverTokenEndpoint(authority: URL): Promise<URL> {
    const discoveryUrl = new URL(authority);
    discoveryUrl.pathname = `${authority.pathname.replace(/\/+$/, '')}/.well-known/openid-configuration`;
    discoveryUrl.hash = '';
    const { statusCode, data } = await requestExternalOAuth(discoveryUrl, DISCOVERY_TIMEOUT_MS);
    if (!isSuccess(statusCode)) throw new Error(`OAuth2 authority discovery returned HTTP status ${statusCode}`);
    const endpoint = parseDiscoveryDocument(data);
    if (!endpoint) throw new Error('OAuth2 authority discovery must return an absolute HTTPS token_endpoint without user info');
    return endpoint;
}

function parseDiscoveryDocument(data: string): URL | undefined {
    try {
        const metadata = JSON.parse(data) as { token_endpoint?: unknown } | null;
        const value = metadata?.token_endpoint;
        return typeof value === 'string' ? tryParseAbsoluteHttpsUrl(value.trim()) : undefined;
    } catch {
        // Do not retain any part of the discovery document in diagnostics.
        return undefined;
    }
}

export async function fetchExternalOAuthAccessToken(endpoint: ExternalTokenEndpoint, clientId: string, clientSecret: string): Promise<OAuthTokenResponse> {
    const url = await endpoint.resolve();
    const params = clientCredentialsBody(clientId, clientSecret);
    if (endpoint.scope?.trim()) params.append('scope', endpoint.scope);
    const body = params.toString();
    const { statusCode, data } = await requestExternalOAuth(url, TOKEN_TIMEOUT_MS, body);
    if (!isSuccess(statusCode)) throw new OAuthTokenHttpError(statusCode, data, true);
    return parseTokenResponse(data);
}

function parseTokenResponse(data: string): OAuthTokenResponse {
    try {
        const response = JSON.parse(data) as OAuthTokenResponse | null;
        // gRPC authorization metadata requires printable ASCII.
        const token = response?.access_token;
        if (typeof token === 'string' && /^[\x20-\x7e]+$/.test(token)) return response!;
    } catch {
        // JSON parser errors can quote the response, including tokens.
    }
    throw new Error('External OAuth2 token response did not contain a valid access_token');
}

function isSuccess(statusCode: number): boolean {
    return statusCode >= 200 && statusCode < 300;
}

type ExternalOAuthResponse = { statusCode: number; data: string };

function requestExternalOAuth(url: URL, timeoutMs: number, body?: string): Promise<ExternalOAuthResponse> {
    return new Promise<ExternalOAuthResponse>((resolve, reject) => {
        const request = https.request(url, secureRequestOptions(timeoutMs, body), response => {
            let data = '';
            response.setEncoding('utf8');
            response.on('error', reject);
            response.on('data', chunk => data += chunk);
            response.on('end', () => resolve({ statusCode: response.statusCode ?? 0, data }));
        });
        request.on('error', reject);
        request.end(body);
    }).catch(() => {
        // Transport errors may contain the URL or other request data.
        throw new Error('External OAuth2 HTTPS request failed');
    });
}

function secureRequestOptions(timeoutMs: number, body?: string): https.RequestOptions {
    const tls = { rejectUnauthorized: true, signal: AbortSignal.timeout(timeoutMs) };
    if (body === undefined) return { ...tls, method: 'GET' };
    return {
        ...tls,
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body)
        }
    };
}
