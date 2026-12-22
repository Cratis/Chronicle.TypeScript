// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { externalTokenEndpoint, fetchExternalOAuthAccessToken } from '../ExternalTokenEndpoint.js';

const httpsRequest = vi.hoisted(() => vi.fn());
vi.mock('node:https', () => ({ request: httpsRequest }));
afterEach(() => httpsRequest.mockReset());

const tokenEndpoint = 'https://tokens.example/token';
const authority = 'https://identity.example';
const clientId = 'fixture:id +';
const clientSecret = 'fixture:päss %';

function respondWith(payload: object) {
    const end = vi.fn((_body?: string) => {});
    httpsRequest.mockImplementationOnce((_url, _options, onResponse: (response: Readable & Pick<IncomingMessage, 'statusCode'>) => void) => {
        const response = Object.assign(Readable.from([JSON.stringify(payload)]), { statusCode: 200 });
        const request = new EventEmitter();
        return Object.assign(request, { end: (body?: string) => { end(body); onResponse(response); } });
    });
    return end;
}

describe('when authenticating a client at an external token endpoint', () => {
    it.each([
        { name: 'only Basic is advertised', methods: ['client_secret_basic'], override: undefined, basic: true },
        { name: 'only post is advertised', methods: ['client_secret_post'], override: undefined, basic: false },
        { name: 'both methods are advertised', methods: ['client_secret_basic', 'client_secret_post'], override: undefined, basic: false },
        { name: 'an override takes precedence over discovery', methods: ['client_secret_post'], override: 'client_secret_basic', basic: true },
        { name: 'an explicit endpoint uses the override without discovery', methods: undefined, override: 'client_secret_basic', basic: true }
    ] as const)('should send credentials in exactly one place when $name', async ({ methods, override, basic }) => {
        if (methods) respondWith({ token_endpoint: tokenEndpoint, token_endpoint_auth_methods_supported: methods });
        const end = respondWith({ access_token: 'fixture-token' });
        const endpoint = externalTokenEndpoint({
            ...(methods ? { authority } : { tokenEndpoint }),
            tokenEndpointAuthMethod: override,
            scope: 'events:write'
        })!;

        await fetchExternalOAuthAccessToken(endpoint, clientId, clientSecret);

        const { headers } = httpsRequest.mock.lastCall![1];
        expect({ authorization: headers.Authorization, form: Object.fromEntries(new URLSearchParams(end.mock.lastCall![0])) }).toEqual({
            authorization: basic ? `Basic ${Buffer.from('fixture%3Aid+%2B:fixture%3Ap%C3%A4ss+%25').toString('base64')}` : undefined,
            form: {
                grant_type: 'client_credentials',
                scope: 'events:write',
                ...(basic ? {} : { client_id: clientId, client_secret: clientSecret })
            }
        });
    });

    it.each([
        ['CERT_HAS_EXPIRED', 'CERT_HAS_EXPIRED'],
        ['ECONNREFUSED', undefined]
    ])('should keep only the code of a TLS failure when the request fails with %s', async (code, kept) => {
        httpsRequest.mockImplementationOnce(() => {
            const request = new EventEmitter();
            return Object.assign(request, { end: () => request.emit('error', Object.assign(new Error(`failed: ${tokenEndpoint}`), { code })) });
        });

        const failure = await fetchExternalOAuthAccessToken(externalTokenEndpoint({ tokenEndpoint })!, clientId, clientSecret).catch(error => error);

        expect({ message: failure.message, code: failure.code, cause: failure.cause })
            .toEqual({ message: 'External OAuth2 HTTPS request failed', code: kept, cause: undefined });
    });

    it('should not send credentials when discovery advertises neither supported method', async () => {
        respondWith({ token_endpoint: tokenEndpoint, token_endpoint_auth_methods_supported: ['private_key_jwt'] });
        const end = respondWith({ access_token: 'fixture-token' });
        const endpoint = externalTokenEndpoint({ authority })!;

        const result = await fetchExternalOAuthAccessToken(endpoint, clientId, clientSecret).catch((error: unknown) => error);

        expect({ rejected: result instanceof Error, requestsWithCredentials: end.mock.calls.length }).toEqual({
            rejected: true,
            requestsWithCredentials: 0
        });
    });
});
