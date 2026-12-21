// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createServer, type Server } from 'node:http';
import { createServer as createSocketServer, type AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchOAuthAccessToken, OAuthTokenHttpError } from '../fetchOAuthAccessToken.js';

// Stands in for anything a token endpoint, proxy or gateway may echo back.
const marker = 'endpoint-echoed-value-7f3a';

let server: Server;
let endpoint: string;
let reply: { status: number; body: string };

beforeAll(async () => {
    server = createServer((request, response) => {
        request.resume();
        response.writeHead(reply.status, { 'content-type': 'application/json' });
        response.end(reply.body);
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/connect/token`;
});

afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

// Every own property of the error and its causes, including non-enumerable ones such as a raw packet.
function describeChain(error: unknown): string {
    const parts: string[] = [];
    for (let current = error; current instanceof Object; current = (current as { cause?: unknown }).cause) {
        for (const name of Object.getOwnPropertyNames(current)) {
            const value = (current as Record<string, unknown>)[name];
            parts.push(name, Buffer.isBuffer(value) ? value.toString('latin1') : String(value));
        }
    }
    return parts.join(' ');
}

async function failure(url = endpoint): Promise<Error> {
    return fetchOAuthAccessToken(url, 'client', 'not-a-real-value', false).then(
        () => { throw new Error('expected the token request to fail'); },
        (error: Error) => error);
}

describe('when the token endpoint fails', () => {
    it.each([
        ['an OAuth error with a description', 401, JSON.stringify({ error: 'invalid_client', error_description: marker }), marker],
        ['an unknown OAuth error code', 400, JSON.stringify({ error: marker }), marker],
        ['a proxy page', 502, `<html>${marker}</html>`, marker],
        // JSON parse errors quote the start of the input, so the whole body is the echoed value here.
        ['a success status with a body that is not JSON', 200, 'q7f3a', 'q7f3a'],
        ['a success status without an access token', 200, JSON.stringify({ token_type: marker }), marker],
        ['an access token that cannot be sent as metadata', 200, JSON.stringify({ access_token: `${marker}\n` }), marker]
    ])('should leave the response body out of the error for %s', async (_, status, body, echoed) => {
        reply = { status, body };
        const error = await failure();
        expect(describeChain(error)).not.toContain(echoed);
    });

    it('should keep the status and a standard OAuth error code', async () => {
        reply = { status: 401, body: JSON.stringify({ error: 'invalid_client', error_description: marker }) };
        const error = await failure() as OAuthTokenHttpError;
        expect(error).toBeInstanceOf(OAuthTokenHttpError);
        expect(error.statusCode).toBe(401);
        expect(error.errorCode).toBe('invalid_client');
        expect(error.message).toBe('Token request failed with status 401: invalid_client');
    });
});

describe('when the token endpoint answers with bytes that are not HTTP', () => {
    it('should leave the received bytes out of the error and its causes', async () => {
        const socketServer = createSocketServer(socket => {
            socket.once('data', () => socket.end(`HTTP/1.1 200 OK\r\nX-Echo: \u0001${marker}\r\n\r\n`));
        });
        await new Promise<void>(resolve => socketServer.listen(0, '127.0.0.1', resolve));
        try {
            const error = await failure(`http://127.0.0.1:${(socketServer.address() as AddressInfo).port}/connect/token`);
            expect(error.message).toMatch(/^Token request failed/);
            expect(describeChain(error)).not.toContain(marker);
        } finally {
            await new Promise<void>(resolve => socketServer.close(() => resolve()));
        }
    });
});
