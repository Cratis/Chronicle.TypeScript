// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createServer, ServerError, type ServiceImplementation } from 'nice-grpc';
import { ConnectionServiceDefinition, EventSequencesDefinition, EventStoresDefinition, OccurrencesDefinition, ServerDefinition } from '@cratis/chronicle.contracts';
import { status } from '@grpc/grpc-js';
import { ChronicleConnection } from './ChronicleConnection.js';
import { ChronicleClient } from '../ChronicleClient.js';
import { ChronicleOptions } from '../ChronicleOptions.js';
import { OAuthTokenHttpError } from './fetchOAuthAccessToken.js';
import { RejectedChronicleCredentials } from './RejectedChronicleCredentials.js';
import { ClientError } from 'nice-grpc-common';

const { fetchToken, httpsRequest } = vi.hoisted(() => ({ fetchToken: vi.fn(), httpsRequest: vi.fn() }));
vi.mock('node:https', async importOriginal => ({ ...await importOriginal<typeof import('node:https')>(), request: httpsRequest }));
vi.mock('./fetchOAuthAccessToken.js', async importOriginal => ({ ...await importOriginal<typeof import('./fetchOAuthAccessToken.js')>(), fetchOAuthAccessToken: fetchToken }));
vi.mock('./KernelKeepAlive.js', () => ({ KernelKeepAlive: class { async start() {} } }));

const servers: Array<ReturnType<typeof createServer>> = [];
const connections: ChronicleConnection[] = [];
const clients: ChronicleClient[] = []; 

async function listen(rejectAnonymous = false): Promise<number> {
    const server = createServer();
    const unsupported = async () => { throw new Error('Unexpected RPC'); };
    const methods = Object.fromEntries(Object.keys(ConnectionServiceDefinition.methods).map(name => [name, unsupported]));
    server.add(ConnectionServiceDefinition, {
        ...methods, checkCompatibility: async () => {
            if (rejectAnonymous) throw new ServerError(status.UNAUTHENTICATED, 'Unauthenticated');
            return { IsCompatible: true, Incompatibilities: [], ServerVersion: '19.37.4' };
        }
    } as ServiceImplementation<typeof ConnectionServiceDefinition>);
    servers.push(server);
    return server.listen('127.0.0.1:0');
}

async function listenAuthenticated(onCheck?: () => void): Promise<number> {
    const server = createServer();
    const authenticate = async (_request: unknown, context: { metadata: { get(key: string): string | undefined } }) => {
        if (context.metadata.get('authorization') !== 'Bearer fresh' &&
            context.metadata.get('api-key') !== 'valid') throw new ServerError(status.UNAUTHENTICATED, 'Unauthenticated');
    };
    const unsupported = async () => { throw new Error('Unexpected RPC'); };
    server.add(ConnectionServiceDefinition, {
        ...Object.fromEntries(Object.keys(ConnectionServiceDefinition.methods).map(name => [name, unsupported])),
        checkCompatibility: async (request, context) => {
            onCheck?.();
            await authenticate(request, context);
            return { IsCompatible: true, Incompatibilities: [], ServerVersion: '19.37.4' };
        }
    } as ServiceImplementation<typeof ConnectionServiceDefinition>);
    server.add(ServerDefinition, {
        ...Object.fromEntries(Object.keys(ServerDefinition.methods).map(name => [name, unsupported])),
        getVersionInfo: async () => ({}), resetKernelState: unsupported
    } as ServiceImplementation<typeof ServerDefinition>);
    server.add(EventStoresDefinition, {
        ...Object.fromEntries(Object.keys(EventStoresDefinition.methods).map(name => [name, unsupported])),
        allEventStores: async () => ({ IsAuthorized: true, Data: [] }),
        ensureEventStore: unsupported, observeEventStores: unsupported
    } as ServiceImplementation<typeof EventStoresDefinition>);
    servers.push(server);
    return server.listen('127.0.0.1:0');
}

function replyFromHttps(statusCode: number, data: string) {
    const end = vi.fn<(body?: string) => void>();
    httpsRequest.mockImplementationOnce((_url, _options, respond) => Object.assign(new EventEmitter(), {
        end: (body?: string) => {
            end(body);
            queueMicrotask(() => respond(Object.assign(Readable.from([data]), { statusCode })));
        }
    }));
    return end;
}

function externalConnectionString(host: string): string {
    return `chronicle://${encodeURIComponent('fixture-client')}:${encodeURIComponent('fixture-password')}@${host}`;
}

afterEach(async () => {
    for (const client of clients) client.dispose();
    for (const connection of connections) connection.dispose();
    for (const server of servers) await server.shutdown();
    connections.length = 0;
    clients.length = 0;
    servers.length = 0;
    fetchToken.mockReset();
    httpsRequest.mockReset();
    vi.useRealTimers();
});

describe('external client credentials', () => {
    it('posts the requested scope to the explicit HTTPS endpoint without discovery', async () => {
        const port = await listenAuthenticated();
        fetchToken.mockResolvedValue({ access_token: 'fresh' });
        const end = replyFromHttps(200, '{"access_token":"fresh"}');
        const tokenEndpoint = 'https://identity.example/oauth/token?realm=chronicle';
        const client = new ChronicleClient(ChronicleOptions.fromConnectionString(
            externalConnectionString(`127.0.0.1:${port}?disableTls=true`), {
                authentication: { authority: 'https://other.example/oidc', tokenEndpoint, scope: 'chronicle.read chronicle.write' },
                discoveryPatterns: []
            }));
        clients.push(client);

        await client.getEventStores();

        expect(httpsRequest).toHaveBeenCalledTimes(1);
        const [url, options] = httpsRequest.mock.calls[0];
        expect(url.href).toBe(tokenEndpoint);
        expect(options).toMatchObject({ method: 'POST', rejectUnauthorized: true });
        expect(Object.fromEntries(new URLSearchParams(end.mock.calls[0][0]))).toEqual({
            grant_type: 'client_credentials', client_id: 'fixture-client', client_secret: 'fixture-password',
            scope: 'chronicle.read chronicle.write'
        });
        expect(fetchToken).not.toHaveBeenCalled();
    });

    it('discovers the HTTPS token endpoint once across kernel selections without sending credentials to discovery', async () => {
        const first = await listen();
        const second = await listen();
        const discoveryEnd = replyFromHttps(200, '{"token_endpoint":"https://tokens.example/oauth2/token"}');
        const tokenEnd = replyFromHttps(200, '{"access_token":"fresh"}');
        const connection = new ChronicleConnection({
            connectionString: externalConnectionString(`127.0.0.1:${first},127.0.0.1:${second}?disableTls=true&loadBalancer=round-robin`),
            authentication: { authority: 'https://identity.example/issuer/', scope: 'chronicle.read' }
        });
        connections.push(connection);

        await connection.connect();
        await connection.reconnect();

        expect(httpsRequest.mock.calls.map(([url]) => url.href)).toEqual([
            'https://identity.example/issuer/.well-known/openid-configuration', 'https://tokens.example/oauth2/token'
        ]);
        expect(httpsRequest.mock.calls[0][1]).toMatchObject({ method: 'GET', rejectUnauthorized: true });
        expect(discoveryEnd).toHaveBeenCalledWith(undefined);
        expect(new URLSearchParams(tokenEnd.mock.calls[0][0]).get('scope')).toBe('chronicle.read');
        expect(fetchToken).not.toHaveBeenCalled();
    });

    it.each([
        { authority: '/relative' },
        { tokenEndpoint: 'http://identity.example/connect/token' },
        { tokenEndpoint: 'https://fixture-client:fixture-password@identity.example/token' },
        { scope: 'chronicle.read' }
    ])('rejects invalid external settings without a network request (%#)', authentication => {
        expect(() => clients.push(new ChronicleClient(ChronicleOptions.fromConnectionString(
            externalConnectionString('localhost:35000?disableTls=true'), { authentication, discoveryPatterns: [], skipKeepAlive: true }
        )))).toThrow(TypeError);
        expect(httpsRequest).not.toHaveBeenCalled();
        expect(fetchToken).not.toHaveBeenCalled();
    });

    it('never uses implicit development credentials for an external authority', () => {
        expect(() => clients.push(new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
            authentication: { authority: 'https://identity.example' }, discoveryPatterns: [], skipKeepAlive: true
        })))).toThrow(TypeError);
        expect(httpsRequest).not.toHaveBeenCalled();
        expect(fetchToken).not.toHaveBeenCalled();
    });

    it.each([
        { httpStatus: 200, body: '{"token_endpoint":"http://tokens.example/token"}' },
        { httpStatus: 302, body: '{"token_endpoint":"https://tokens.example/token"}' }
    ])('refuses unsafe discovery results without a token POST (%#)', async ({ httpStatus, body }) => {
        const port = await listen(true);
        replyFromHttps(httpStatus, body);
        const connection = new ChronicleConnection({
            connectionString: externalConnectionString(`127.0.0.1:${port}?disableTls=true`),
            authentication: { authority: 'https://identity.example' }
        });
        connections.push(connection);

        await expect(connection.connect()).rejects.toMatchObject({ code: status.UNAUTHENTICATED });
        expect(httpsRequest.mock.calls.map(([, options]) => options.method)).toEqual(['GET']);
        expect(fetchToken).not.toHaveBeenCalled();
    });

    it.each([
        { statusCode: 401, body: '{"error":"invalid_client","error_description":"fixture-client fixture-password"}', detail: 'invalid_client' },
        { statusCode: 200, body: '{"access_token":"fixture-client\\nfixture-password"}', detail: 'access_token' }
    ])('keeps endpoint values and credentials out of token errors and diagnostics (%#)', async ({ statusCode, body, detail }) => {
        const port = await listen(true);
        const log = vi.fn();
        replyFromHttps(statusCode, body);
        const connection = new ChronicleConnection({
            connectionString: externalConnectionString(`127.0.0.1:${port}?disableTls=true`),
            authentication: { tokenEndpoint: 'https://identity.example/token?secret=fixture-query' },
            logger: { log }
        });
        connections.push(connection);

        const error = await connection.connect().catch((error: unknown) => error);
        expect(error).toMatchObject({ code: status.UNAUTHENTICATED, details: expect.stringContaining(detail) });
        expect(log).toHaveBeenCalled();
        const diagnostics = inspect([error, log.mock.calls], { showHidden: true, depth: 10 });
        for (const value of ['fixture-client', 'fixture-password', 'fixture-query']) expect(diagnostics).not.toContain(value);
    });
});

describe('ChronicleConnection authentication', () => {
    it('uses the selected server for credentials and reuses a token when returning to that server', async () => {
        const first = await listen();
        const second = await listen();
        fetchToken.mockImplementation(async (endpoint: string) => ({ access_token: endpoint, expires_in: 3600 }));
        const connection = new ChronicleConnection({ connectionString: `chronicle://user:secret@127.0.0.1:${first},127.0.0.1:${second}?disableTls=true&loadBalancer=round-robin` });
        connections.push(connection);

        await connection.connect();
        await connection.reconnect();
        await connection.reconnect();

        expect(fetchToken.mock.calls.map(call => call[0]).sort()).toEqual([
            `http://127.0.0.1:${first}/connect/token`,
            `http://127.0.0.1:${second}/connect/token`
        ].sort());
    });

    it('rejects a pre-aborted RPC before starting token acquisition', async () => {
        const port = await listenAuthenticated();
        let resolveToken!: (response: { access_token: string; expires_in: number }) => void;
        fetchToken.mockImplementation(() => new Promise(resolve => { resolveToken = resolve; }));
        const connection = new ChronicleConnection({ connectionString: `chronicle://user:secret@127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);
        await connection.resetChannel();
        const pending = connection.server.getVersionInfo({});
        await vi.waitFor(() => expect(fetchToken).toHaveBeenCalledTimes(1));
        const controller = new AbortController();
        const reason = new Error('already canceled');
        controller.abort(reason);

        await expect(connection.server.getVersionInfo({}, { signal: controller.signal })).rejects.toBe(reason);
        expect(fetchToken).toHaveBeenCalledTimes(1);
        resolveToken({ access_token: 'fresh', expires_in: 3600 });
        await expect(pending).resolves.toBeDefined();
    });

    it('rejects promptly during token acquisition without canceling the shared request for another caller', async () => {
        const port = await listenAuthenticated();
        let resolveToken!: (response: { access_token: string; expires_in: number }) => void;
        fetchToken.mockImplementation(() => new Promise(resolve => { resolveToken = resolve; }));
        const connection = new ChronicleConnection({ connectionString: `chronicle://user:secret@127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);
        await connection.resetChannel();
        const controller = new AbortController();
        const canceled = connection.server.getVersionInfo({}, { signal: controller.signal });
        const continuing = connection.server.getVersionInfo({});
        await vi.waitFor(() => expect(fetchToken).toHaveBeenCalledTimes(1));
        const reason = new Error('caller canceled');
        controller.abort(reason);

        await expect(canceled).rejects.toBe(reason);
        resolveToken({ access_token: 'fresh', expires_in: 3600 });
        await expect(continuing).resolves.toBeDefined();
        expect(fetchToken).toHaveBeenCalledTimes(1);
    });

    it('rejects when a timeout expires while waiting for an OAuth token', async () => {
        const port = await listenAuthenticated();
        fetchToken.mockImplementation(() => new Promise(() => {}));
        const connection = new ChronicleConnection({ connectionString: `chronicle://user:secret@127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);
        await connection.resetChannel();

        await expect(connection.server.getVersionInfo({}, { signal: AbortSignal.timeout(20) }))
            .rejects.toMatchObject({ name: 'TimeoutError' });
        expect(fetchToken).toHaveBeenCalledTimes(1);
    });

    it('keeps an explicit authority across server selections', async () => {
        const first = await listen();
        const second = await listen();
        fetchToken.mockResolvedValue({ access_token: 'token', expires_in: 3600 });
        const connection = new ChronicleConnection({
            connectionString: `chronicle://user:secret@127.0.0.1:${first},127.0.0.1:${second}?disableTls=true&loadBalancer=round-robin`,
            authority: 'http://identity.example:1234'
        });
        connections.push(connection);

        await connection.connect();
        await connection.reconnect();
        expect(fetchToken).toHaveBeenCalledTimes(1);
        expect(fetchToken.mock.calls[0][0]).toBe('http://identity.example:1234/connect/token');
    });

    it('includes the token endpoint failure when the unauthenticated RPC is rejected', async () => {
        const port = await listen(true);
        fetchToken.mockRejectedValue(new Error('invalid_client'));
        const connection = new ChronicleConnection({ connectionString: `chronicle://wrong:wrong@127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);
        await expect(connection.connect()).rejects.toThrow(`http://127.0.0.1:${port}/connect/token: invalid_client`);
    });

    it('preserves the gRPC code, path and original error on a token failure', async () => {
        const port = await listen(true);
        fetchToken.mockRejectedValue(new OAuthTokenHttpError(401, '{"error":"invalid_client"}'));
        const connection = new ChronicleConnection({ connectionString: `chronicle://wrong:wrong@127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);
        const error = await connection.connect().catch(error => error as ClientError);
        expect(error).toBeInstanceOf(ClientError);
        expect(error.code).toBe(status.UNAUTHENTICATED);
        expect(error.path).toContain('CheckCompatibility');
        expect(error.details).toContain('invalid_client');
        expect(error.cause).toBeInstanceOf(ClientError);
    });

    it('refreshes a rejected cached token and retries one unary call', async () => {
        const port = await listenAuthenticated();
        fetchToken.mockResolvedValueOnce({ access_token: 'stale', expires_in: 3600 })
            .mockResolvedValueOnce({ access_token: 'fresh', expires_in: 3600 });
        const connection = new ChronicleConnection({ connectionString: `chronicle://user:secret@127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);
        await expect(connection.connect()).resolves.toBeUndefined();
        expect(fetchToken).toHaveBeenCalledTimes(2);
    });

    describe('when the kernel rejects a stale token on an occurrences call', () => {
        async function connectToOccurrences() {
            const server = createServer();
            const attempts = new Map<string, number>();
            const answer = (name: string, reply: unknown) => async (_request: unknown, context: { metadata: { get(key: string): string | undefined } }) => {
                attempts.set(name, (attempts.get(name) ?? 0) + 1);
                if (context.metadata.get('authorization') !== 'Bearer fresh') throw new ServerError(status.UNAUTHENTICATED, 'Token expired');
                return reply;
            };
            const unsupported = async () => { throw new Error('Unexpected RPC'); };
            server.add(ConnectionServiceDefinition, {
                ...Object.fromEntries(Object.keys(ConnectionServiceDefinition.methods).map(name => [name, unsupported])),
                checkCompatibility: async () => ({ IsCompatible: true, Incompatibilities: [], ServerVersion: '19.37.4' })
            } as ServiceImplementation<typeof ConnectionServiceDefinition>);
            server.add(OccurrencesDefinition, {
                ...Object.fromEntries(Object.keys(OccurrencesDefinition.methods).map(name => [name, unsupported])),
                recordOccurrence: answer('recordOccurrence', { IsSuccess: true, IsAuthorized: true, IsValid: true, Response: { Id: 'occurrence-1', Status: 0 } }),
                recordEffectReceipt: answer('recordEffectReceipt', { IsSuccess: true, IsAuthorized: true, IsValid: true }),
                recordLifecycleOccurrence: answer('recordLifecycleOccurrence', { IsSuccess: true, IsAuthorized: true, IsValid: true }),
                getOccurrence: answer('getOccurrence', { IsSuccess: true, IsAuthorized: true, IsValid: true })
            } as unknown as ServiceImplementation<typeof OccurrencesDefinition>);
            server.add(EventSequencesDefinition, {
                ...Object.fromEntries(Object.keys(EventSequencesDefinition.methods).map(name => [name, unsupported])),
                appendManyForEventSources: answer('appendManyForEventSources', { IsSuccess: true, IsAuthorized: true, IsValid: true })
            } as unknown as ServiceImplementation<typeof EventSequencesDefinition>);
            servers.push(server);
            const port = await server.listen('127.0.0.1:0');
            fetchToken.mockResolvedValueOnce({ access_token: 'stale', expires_in: 3600 })
                .mockResolvedValueOnce({ access_token: 'fresh', expires_in: 3600 });
            const connection = new ChronicleConnection({ connectionString: `chronicle://user:secret@127.0.0.1:${port}?disableTls=true` });
            connections.push(connection);
            await connection.connect();
            return { connection, attempts };
        }

        it.each([
            ['recordOccurrence', (connection: ChronicleConnection) => connection.occurrences.recordOccurrence({ Trigger: 'order-placed', IdempotencyId: 'ingress-1', Payload: '{}' })],
            ['recordEffectReceipt', (connection: ChronicleConnection) => connection.occurrences.recordEffectReceipt({})]
        ])('sends %s once, refreshing the token for the caller\'s own retry', async (name, send) => {
            const { connection, attempts } = await connectToOccurrences();
            await expect(send(connection)).rejects.toMatchObject({ code: status.UNAUTHENTICATED });
            expect(attempts.get(name)).toBe(1);
            expect(fetchToken).toHaveBeenCalledTimes(2);
            await expect(send(connection)).resolves.toMatchObject({ IsAuthorized: true });
            expect(attempts.get(name)).toBe(2);
        });

        it.each([
            ['recordLifecycleOccurrence', (connection: ChronicleConnection) => connection.occurrences.recordLifecycleOccurrence({ ActivationId: 'deployment' })],
            ['appendManyForEventSources', (connection: ChronicleConnection) => connection.receiptedEventSequences!.appendManyForEventSources({
                EffectReceipt: { OccurrenceId: 'occurrence-1', EffectKey: 'effect', Epoch: 1n }
            })]
        ] as const)('refreshes credentials without resending %s', async (operation, send) => {
            const { connection, attempts } = await connectToOccurrences();
            await expect(send(connection)).rejects.toMatchObject({ code: status.UNAUTHENTICATED });
            expect(attempts.get(operation)).toBe(1);
            expect(fetchToken).toHaveBeenCalledTimes(2);
            await expect(send(connection)).resolves.toMatchObject({ IsAuthorized: true });
            expect(attempts.get(operation)).toBe(2);
        });

        it('still retries a read once with a refreshed token', async () => {
            const { connection, attempts } = await connectToOccurrences();
            await expect(connection.occurrences.getOccurrence({ OccurrenceId: 'occurrence-1' })).resolves.toMatchObject({ IsAuthorized: true });
            expect(attempts.get('getOccurrence')).toBe(2);
        });
    });

    it('does not retry streaming calls after an unauthenticated response', async () => {
        const server = createServer();
        const attempts = vi.fn();
        const unsupported = async () => { throw new Error('Unexpected RPC'); };
        server.add(ConnectionServiceDefinition, {
            ...Object.fromEntries(Object.keys(ConnectionServiceDefinition.methods).map(name => [name, unsupported])),
            checkCompatibility: async () => ({ IsCompatible: true, Incompatibilities: [], ServerVersion: '19.37.4' }),
            observeConnectedClients: async function* () {
                attempts();
                throw new ServerError(status.UNAUTHENTICATED, 'Token expired');
            }
        } as ServiceImplementation<typeof ConnectionServiceDefinition>);
        servers.push(server);
        const port = await server.listen('127.0.0.1:0');
        fetchToken.mockResolvedValue({ access_token: 'stale', expires_in: 3600 });
        const connection = new ChronicleConnection({ connectionString: `chronicle://user:secret@127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);
        await connection.connect();
        const observe = async () => { for await (const _ of connection.connections.observeConnectedClients({})) { /* drain */ } };
        await expect(observe()).rejects.toMatchObject({ code: status.UNAUTHENTICATED });
        expect(attempts).toHaveBeenCalledTimes(1);
        expect(fetchToken).toHaveBeenCalledTimes(1);
    });

    it('connects after two startup invalid_client responses', async () => {
        const port = await listenAuthenticated();
        fetchToken.mockRejectedValueOnce(new OAuthTokenHttpError(401, '{"error":"invalid_client"}'))
            .mockRejectedValueOnce(new OAuthTokenHttpError(401, '{"error":"invalid_client"}'))
            .mockResolvedValue({ access_token: 'fresh', expires_in: 3600 });
        const client = new ChronicleClient(ChronicleOptions.fromConnectionString(`chronicle://user:secret@127.0.0.1:${port}?disableTls=true`, { discoveryPatterns: [] }));
        clients.push(client);
        await expect(client.getEventStores()).resolves.toEqual([]);
        expect(fetchToken).toHaveBeenCalledTimes(3);
    }, 10000);

    it('rejects persistent OAuth credential rejections after three connection attempts', async () => {
        const port = await listenAuthenticated();
        fetchToken.mockRejectedValue(new OAuthTokenHttpError(400, '{"error":"invalid_client"}'));
        const client = new ChronicleClient(ChronicleOptions.fromConnectionString(`chronicle://user:secret@127.0.0.1:${port}?disableTls=true`, { discoveryPatterns: [] }));
        clients.push(client);
        await expect(client.getEventStores()).rejects.toBeInstanceOf(RejectedChronicleCredentials);
        expect(fetchToken).toHaveBeenCalledTimes(3);
    }, 10000);

    it('keeps retrying proxy 403 responses without an OAuth error code', async () => {
        const random = vi.spyOn(Math, 'random').mockReturnValue(0);
        // Restore even when the test times out, so a hang cannot leak the stub into later tests.
        onTestFinished(() => random.mockRestore());
        let fourthCheck!: () => void;
        const reachedFourthCheck = new Promise<void>(resolve => fourthCheck = resolve);
        const checks = vi.fn(() => { if (checks.mock.calls.length === 4) fourthCheck(); });
        const port = await listenAuthenticated(checks);
        fetchToken.mockRejectedValue(new OAuthTokenHttpError(403, '<html>blocked</html>'));
        const client = new ChronicleClient(ChronicleOptions.fromConnectionString(`chronicle://user:secret@127.0.0.1:${port}?disableTls=true`, { discoveryPatterns: [] }));
        clients.push(client);
        let settled = false;
        const pending = client.getEventStores().then(() => undefined, error => error as Error).finally(() => settled = true);
        // Wait for the fourth attempt itself rather than a wall-clock window; a credential
        // rejection would stop after three attempts and settle the call instead.
        await Promise.race([reachedFourthCheck, pending]);
        expect(settled).toBe(false);
        expect(checks.mock.calls.length).toBeGreaterThanOrEqual(4);
        client.dispose();
        expect((await pending).message).toMatch(/disposed/);
    }, 15000);

    it('rejects an API key after three unauthenticated kernel responses', async () => {
        const checks = vi.fn();
        const port = await listenAuthenticated(checks);
        const client = new ChronicleClient(ChronicleOptions.fromConnectionString(`chronicle://127.0.0.1:${port}?disableTls=true&apiKey=wrong`, { discoveryPatterns: [] }));
        clients.push(client);
        await expect(client.getEventStores()).rejects.toBeInstanceOf(RejectedChronicleCredentials);
        expect(checks).toHaveBeenCalledTimes(3);
    }, 10000);

    it('reports the selected endpoint and underlying failure for development credentials', async () => {
        const port = await listen();
        fetchToken.mockRejectedValue(new Error('ECONNREFUSED'));
        const connection = new ChronicleConnection({ connectionString: `chronicle://127.0.0.1:${port}?disableTls=true` });
        connections.push(connection);

        await expect(connection.connect()).resolves.toBeUndefined();
        expect(fetchToken.mock.calls[0][1]).toBe('chronicle-dev-client');
    });
});
