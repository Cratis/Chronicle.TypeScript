// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientError, createServer, ServerError, Status, type CallContext, type Metadata, type ServiceImplementation } from 'nice-grpc';
import { ConnectionServiceDefinition, EventSequencesDefinition, MaterializedReadModelsDefinition, ReadModelsDefinition } from '@cratis/chronicle.contracts';
import { CallDeadlineExceeded } from '../../CallDeadlineExceeded.js';
import { ChronicleConnection } from '../../ChronicleConnection.js';
import * as oauth from '../../fetchOAuthAccessToken.js';

function service<T extends Parameters<ReturnType<typeof createServer>['add']>[0]>(definition: T, handlers: Partial<ServiceImplementation<T>>): ServiceImplementation<T> {
    return { ...Object.fromEntries(Object.keys(definition.methods).map(name => [name, () => { throw new Error('Unexpected RPC'); }])),
        ...handlers } as ServiceImplementation<T>;
}

function trailers() {
    let next = Promise.withResolvers<void>();
    const onTrailer = vi.fn((_metadata: Metadata) => next.resolve());
    return {
        onTrailer,
        async received() {
            await next.promise;
            next = Promise.withResolvers<void>();
            // The middleware processes the failure after the transport delivers its trailer.
            await new Promise<void>(resolve => setImmediate(resolve));
        }
    };
}

function unavailable(context: CallContext, retryAfter?: string, details = 'promotion in progress'): never {
    if (retryAfter !== undefined) context.trailer.set('retry-after', retryAfter);
    throw new ServerError(Status.UNAVAILABLE, details);
}

describe('when a unary call fails while the read model is unavailable', () => {
    const server = createServer();
    const getInstanceByKey = vi.fn<ServiceImplementation<typeof ReadModelsDefinition>['getInstanceByKey']>();
    const getInstances = vi.fn<ServiceImplementation<typeof MaterializedReadModelsDefinition>['getInstances']>();
    const append = vi.fn<ServiceImplementation<typeof EventSequencesDefinition>['append']>();
    let connectionString: string;
    let connection: ChronicleConnection;

    beforeAll(async () => {
        server.add(ConnectionServiceDefinition, service(ConnectionServiceDefinition, {
            checkCompatibility: async () => ({ IsCompatible: true, Incompatibilities: [] })
        }));
        server.add(ReadModelsDefinition, service(ReadModelsDefinition, { getInstanceByKey }));
        server.add(MaterializedReadModelsDefinition, service(MaterializedReadModelsDefinition, { getInstances }));
        server.add(EventSequencesDefinition, service(EventSequencesDefinition, { append }));
        const port = await server.listen('127.0.0.1:0');
        connectionString = `chronicle://127.0.0.1:${port}/?disableTls=true&auth=none`;
        connection = new ChronicleConnection({ connectionString, defaultCallDeadline: 8_000 });
        await connection.connect();
    });

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        vi.spyOn(Math, 'random').mockReturnValue(0.5);
        getInstanceByKey.mockReset().mockImplementation(async () => ({ ReadModel: 'book' }));
        getInstances.mockReset().mockImplementation(async () => ({ Instances: ['book'] }));
        append.mockReset().mockImplementation((_request, context) => unavailable(context));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    afterAll(async () => {
        connection?.dispose();
        await server.shutdown();
    });

    it.each([
        { retryAfter: '2', random: 0.5, expectedDelay: 2_200 },
        { retryAfter: '9', random: 0.99, expectedDelay: 10_000 },
        { retryAfter: '10', random: 0.99, expectedDelay: 10_000 }
    ])('should return a successful retry after $expectedDelay ms for retry-after: $retryAfter, forwarding trailers and headers', async ({ retryAfter, random, expectedDelay }) => {
        vi.mocked(Math.random).mockReturnValue(random);
        const { onTrailer, received } = trailers();
        const onHeader = vi.fn<(metadata: Metadata) => void>();
        let retryTime: number | undefined;
        getInstanceByKey.mockImplementationOnce((_request, context) => unavailable(context, retryAfter));
        getInstanceByKey.mockImplementationOnce(async (_request, context) => {
            retryTime = performance.now();
            context.header.set('read-attempt', 'retry');
            return { ReadModel: 'book' };
        });

        const result = connection.readModels.getInstanceByKey({ SessionId: '' }, { onTrailer, onHeader });
        await received();
        await vi.advanceTimersByTimeAsync(expectedDelay - 1);
        expect(getInstanceByKey).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);

        await expect(result).resolves.toMatchObject({ ReadModel: 'book' });
        expect(retryTime).toBe(expectedDelay);
        expect(onTrailer.mock.calls[0][0].get('retry-after')).toBe(retryAfter);
        expect(onTrailer).toHaveBeenCalledTimes(2);
        expect(onHeader.mock.lastCall?.[0].get('read-attempt')).toBe('retry');
    });

    it('should report the last Unavailable error after five attempts', async () => {
        const clock = trailers();
        const attemptTimes: number[] = [];
        getInstanceByKey.mockImplementation((_request, context) => {
            attemptTimes.push(performance.now());
            return unavailable(context, undefined, `attempt ${attemptTimes.length}`);
        });

        const result = connection.readModels.getInstanceByKey({}, { onTrailer: clock.onTrailer }).catch(error => error);
        for (let retry = 0; retry < 4; retry++) {
            await clock.received();
            await vi.advanceTimersToNextTimerAsync();
        }

        const error = await result;
        expect(error).toBeInstanceOf(ClientError);
        expect(error).toMatchObject({ code: Status.UNAVAILABLE, details: 'attempt 5' });
        expect(attemptTimes).toEqual([0, 1_000, 2_500, 4_750, 8_125]);
    });

    it('should cancel immediately while waiting and not send another call', async () => {
        const controller = new AbortController();
        const { onTrailer, received } = trailers();
        getInstanceByKey.mockImplementationOnce((_request, context) => unavailable(context, '2'));
        const result = connection.readModels.getInstanceByKey({}, { signal: controller.signal, onTrailer }).catch(error => error);
        await received();

        controller.abort();

        expect(await result).toBe(controller.signal.reason);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(getInstanceByKey).toHaveBeenCalledTimes(1);
    });

    it.each(['disconnect', 'dispose'] as const)('should end the retry wait immediately with the last Unavailable after %s', async stop => {
        const disposedConnection = new ChronicleConnection({ connectionString });
        try {
            await disposedConnection.connect();
            const { onTrailer, received } = trailers();
            getInstanceByKey.mockImplementationOnce((_request, context) => unavailable(context, '2'));
            const result = disposedConnection.readModels.getInstanceByKey({}, { onTrailer }).catch(error => error);
            await received();

            disposedConnection[stop]();

            expect(await result).toMatchObject({ code: Status.UNAVAILABLE, details: 'promotion in progress' });
            expect(performance.now()).toBe(0);
            await vi.advanceTimersByTimeAsync(2_200);
            expect(getInstanceByKey).toHaveBeenCalledTimes(1);
        } finally {
            disposedConnection.dispose();
        }
    });

    it('should return Unavailable without waiting when a retry would reach the deadline', async () => {
        vi.mocked(Math.random).mockReturnValue(0);
        getInstances.mockImplementationOnce((_request, context) => unavailable(context, '8'));

        await expect(connection.materializedReadModels.getInstances({})).rejects.toMatchObject({ code: Status.UNAVAILABLE });
        expect(getInstances).toHaveBeenCalledTimes(1);
    });

    it('should give the next attempt only the remaining deadline', async () => {
        const { onTrailer, received } = trailers();
        const retryStarted = Promise.withResolvers<void>();
        getInstances.mockImplementationOnce((_request, context) => unavailable(context, '5'));
        getInstances.mockImplementationOnce(async (_request, { signal }) => {
            retryStarted.resolve();
            await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }));
            return {};
        });
        const result = connection.materializedReadModels.getInstances({}, { onTrailer }).catch(error => error);
        await received();
        await vi.advanceTimersByTimeAsync(5_500);
        await retryStarted.promise;

        await vi.advanceTimersByTimeAsync(2_500);

        expect(await result).toBeInstanceOf(CallDeadlineExceeded);
        expect(getInstances).toHaveBeenCalledTimes(2);
    });

    it('should return Unavailable when the next wait would exceed ten seconds of waits', async () => {
        const { onTrailer, received } = trailers();
        getInstanceByKey.mockImplementation((_request, context) => unavailable(context, '4'));
        const result = connection.readModels.getInstanceByKey({}, { onTrailer }).catch(error => error);
        for (let index = 0; index < 2; index++) {
            await received();
            await vi.advanceTimersByTimeAsync(4_400);
        }

        expect(await result).toMatchObject({ code: Status.UNAVAILABLE });
        expect(getInstanceByKey).toHaveBeenCalledTimes(3);
    });

    it('should use the backoff when retry-after is malformed', async () => {
        const { onTrailer, received } = trailers();
        let retryTime: number | undefined;
        getInstanceByKey.mockImplementationOnce((_request, context) => unavailable(context, '2 seconds'));
        getInstanceByKey.mockImplementationOnce(async () => {
            retryTime = performance.now();
            return { ReadModel: 'book' };
        });
        const result = connection.readModels.getInstanceByKey({}, { onTrailer });
        await received();

        await vi.advanceTimersToNextTimerAsync();

        await expect(result).resolves.toMatchObject({ ReadModel: 'book' });
        expect(retryTime).toBe(1_000);
    });

    it('should retry an unavailable paged read with the refreshed token', async () => {
        const fetchToken = vi.spyOn(oauth, 'fetchOAuthAccessToken')
            .mockResolvedValueOnce({ access_token: 'stale', expires_in: 3600 })
            .mockResolvedValue({ access_token: 'refreshed', expires_in: 3600 });
        const authenticated = new ChronicleConnection({ connectionString: connectionString.replace('&auth=none', ''), defaultCallDeadline: 8_000 });
        try {
            await authenticated.connect();
            const clock = trailers();
            getInstances.mockImplementationOnce(() => { throw new ServerError(Status.UNAUTHENTICATED, 'Token expired'); });
            getInstances.mockImplementationOnce((_request, context) => unavailable(context, '1'));
            const result = authenticated.materializedReadModels.getInstances({}, {
                onTrailer(trailer) {
                    if (trailer.get('retry-after') !== undefined) clock.onTrailer(trailer);
                }
            });
            await clock.received();

            await vi.advanceTimersToNextTimerAsync();

            await expect(result).resolves.toMatchObject({ Instances: ['book'] });
            expect(performance.now()).toBe(1_100);
            expect(fetchToken).toHaveBeenCalledTimes(2);
            expect(getInstances.mock.calls.map(([, context]) => context.metadata.get('authorization'))).toEqual([
                'Bearer stale', 'Bearer refreshed', 'Bearer refreshed'
            ]);
        } finally {
            authenticated.dispose();
        }
    });

    it('should return another status without attempting a retry', async () => {
        getInstanceByKey.mockImplementationOnce(() => { throw new ServerError(Status.NOT_FOUND, 'book absent'); });

        await expect(connection.readModels.getInstanceByKey({})).rejects.toMatchObject({ code: Status.NOT_FOUND, details: 'book absent' });
        expect(getInstanceByKey).toHaveBeenCalledTimes(1);
    });

    it('should not retry a read that opens a session', async () => {
        getInstanceByKey.mockImplementationOnce((_request, context) => unavailable(context));

        await expect(connection.readModels.getInstanceByKey({ SessionId: 'session' })).rejects.toMatchObject({ code: Status.UNAVAILABLE });
        expect(getInstanceByKey).toHaveBeenCalledTimes(1);
    });

    it('should not retry an append', async () => {
        await expect(connection.eventSequences.append({})).rejects.toMatchObject({ code: Status.UNAVAILABLE });
        expect(append).toHaveBeenCalledTimes(1);
    });
});
