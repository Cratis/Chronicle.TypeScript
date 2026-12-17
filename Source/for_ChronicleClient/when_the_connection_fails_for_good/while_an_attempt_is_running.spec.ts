// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';
import { IncompatibleChronicleServer } from '../../connection/IncompatibleChronicleServer.js';

chai.should();

const transport = vi.hoisted(() => ({
    resetChannel: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    getVersionInfo: vi.fn(),
    allEventStores: vi.fn(),
    keepAliveStart: vi.fn(),
    lost: undefined as ((reason: string, error: unknown) => void) | undefined
}));

vi.mock('../../connection/ChronicleConnection', () => ({
    ChronicleConnection: class {
        resetChannel = transport.resetChannel;
        connect = transport.connect;
        disconnect = transport.disconnect;
        server = { getVersionInfo: transport.getVersionInfo };
        eventStores = { allEventStores: transport.allEventStores };
    }
}));

vi.mock('../../connection/KernelKeepAlive', () => ({
    KernelKeepAlive: class {
        constructor(_connections: unknown, onLost: (reason: string, error: unknown) => void) {
            transport.lost = onLost;
        }
        start = transport.keepAliveStart;
    }
}));

function deferred<T = void>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

describe('when a connection fails for good while an attempt is running', () => {
    let client: ChronicleClient;
    let failure: IncompatibleChronicleServer;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        transport.resetChannel.mockResolvedValue(undefined);
        transport.connect.mockResolvedValue(undefined);
        transport.getVersionInfo.mockResolvedValue({});
        transport.allEventStores.mockResolvedValue({ IsAuthorized: true, Data: [] });
        transport.keepAliveStart.mockResolvedValue(undefined);
        client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', { discoveryPatterns: [] }));
        failure = new IncompatibleChronicleServer('The server is incompatible.');
    });

    afterEach(() => {
        client.dispose();
        vi.useRealTimers();
    });

    function storeFailure(): void {
        // A terminal failure stored by another path, such as an in-flight call's third rejected sign-in.
        (client as unknown as { failConnection(error: Error): void }).failConnection(failure);
    }

    /** Starts a reconnect whose attempt waits on the returned channel, while an earlier call is still in flight. */
    async function reconnectingWithACallInFlight() {
        await client.getEventStores();
        const inFlight = deferred<unknown>();
        transport.allEventStores.mockReturnValueOnce(inFlight.promise);
        const inFlightCall = Promise.allSettled([client.getEventStores()]);
        await vi.advanceTimersByTimeAsync(0);
        const attempt = deferred();
        transport.connect.mockReturnValueOnce(attempt.promise);
        transport.lost!('keep-alive-ended', new Error('connection unavailable'));
        await vi.advanceTimersByTimeAsync(0);
        transport.connect.mock.calls.should.have.lengthOf(2);
        return { inFlight, inFlightCall, attempt };
    }

    it('should end a running reconnect with the failure instead of trying again', async () => {
        const { inFlight, inFlightCall, attempt } = await reconnectingWithACallInFlight();

        let settled = false;
        const waiting = Promise.allSettled([client.getEventStores()]).finally(() => { settled = true; });
        await vi.advanceTimersByTimeAsync(0);
        inFlight.reject(failure);
        await vi.advanceTimersByTimeAsync(0);
        attempt.reject(new Error('connection unavailable'));
        await vi.advanceTimersByTimeAsync(0);

        // Settled without waiting out a back-off.
        settled.should.be.true;
        const [result] = await waiting;
        result.status.should.equal('rejected');
        if (result.status === 'rejected') result.reason.should.equal(failure);
        await vi.advanceTimersByTimeAsync(60_000);
        transport.resetChannel.mock.calls.should.have.lengthOf(2);
        transport.connect.mock.calls.should.have.lengthOf(2);
        (await inFlightCall)[0].status.should.equal('rejected');
    });

    it('should fail a caller waiting on the reconnect without making its call', async () => {
        const { inFlight, attempt } = await reconnectingWithACallInFlight();
        const waiting = Promise.allSettled([client.getEventStores()]);
        await vi.advanceTimersByTimeAsync(0);

        inFlight.reject(failure);
        await vi.advanceTimersByTimeAsync(0);
        attempt.resolve();
        await vi.advanceTimersByTimeAsync(0);

        const [result] = await waiting;
        result.status.should.equal('rejected');
        if (result.status === 'rejected') result.reason.should.equal(failure);
        transport.allEventStores.mock.calls.should.have.lengthOf(2);
        transport.getVersionInfo.mock.calls.should.have.lengthOf(1);
        transport.keepAliveStart.mock.calls.should.have.lengthOf(1);
        // Released once, by the failure; the attempt and the waiting caller do not handle it again.
        transport.disconnect.mock.calls.should.have.lengthOf(1);
    });

    it('should not rebuild the channel when the connection fails for good while waiting to recover a lost session', async () => {
        await client.getEventStores();
        transport.lost!('keep-alive-session-lost', new Error('session lost'));
        await vi.advanceTimersByTimeAsync(0);
        const waiting = Promise.allSettled([client.getEventStores()]);
        await vi.advanceTimersByTimeAsync(0);

        storeFailure();
        await vi.advanceTimersByTimeAsync(60_000);

        const [result] = await waiting;
        result.status.should.equal('rejected');
        if (result.status === 'rejected') result.reason.should.equal(failure);
        transport.resetChannel.mock.calls.should.have.lengthOf(1);
        transport.connect.mock.calls.should.have.lengthOf(1);
    });

    describe.each([
        ['fails', (attempt: ReturnType<typeof deferred>) => attempt.reject(new Error('connection unavailable'))],
        ['succeeds', (attempt: ReturnType<typeof deferred>) => attempt.resolve()]
    ])('and the first connect attempt then %s', (_outcome, finish) => {
        it('should fail the waiting caller with the failure without trying again or making its call', async () => {
            const attempt = deferred();
            transport.connect.mockReturnValueOnce(attempt.promise);
            let settled = false;
            const waiting = Promise.allSettled([client.getEventStores()]).finally(() => { settled = true; });
            await vi.advanceTimersByTimeAsync(0);
            transport.connect.mock.calls.should.have.lengthOf(1);

            storeFailure();
            finish(attempt);
            await vi.advanceTimersByTimeAsync(0);

            // Settled without waiting out a back-off.
            settled.should.be.true;
            const [result] = await waiting;
            result.status.should.equal('rejected');
            if (result.status === 'rejected') result.reason.should.equal(failure);
            await vi.advanceTimersByTimeAsync(60_000);
            transport.connect.mock.calls.should.have.lengthOf(1);
            transport.getVersionInfo.mock.calls.should.have.lengthOf(0);
            transport.keepAliveStart.mock.calls.should.have.lengthOf(0);
            transport.allEventStores.mock.calls.should.have.lengthOf(0);
            // Released once, by the failure; the attempt and the waiting caller do not handle it again.
            transport.disconnect.mock.calls.should.have.lengthOf(1);
        });
    });
});
