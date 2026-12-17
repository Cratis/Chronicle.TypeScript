// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';
import { ConnectionLifecycle } from '../../connection/ConnectionLifecycle.js';
import type { ChronicleLogEntry } from '../../logging/ChronicleLogEntry.js';
import { ChronicleLogLevel } from '../../logging/ChronicleLogLevel.js';

chai.should();

const transport = vi.hoisted(() => ({
    resetChannel: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    getVersionInfo: vi.fn(),
    allEventStores: vi.fn(),
    startKeepAlive: vi.fn()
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
        start = transport.startKeepAlive;
    }
}));

describe.each([
    ['getVersionInfo', undefined],
    ['resetChannel', () => new DOMException('Connection was disconnected.', 'AbortError')]
] as const)('when disposing the client during the initial connect while %s is pending', (step, cancellation) => {
    let client: ChronicleClient;
    let outcome: unknown;
    const log = vi.fn<(entry: ChronicleLogEntry) => void>();

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        vi.spyOn(ConnectionLifecycle.prototype, 'connected');
        transport.resetChannel.mockResolvedValue(undefined);
        transport.connect.mockResolvedValue(undefined);
        transport.getVersionInfo.mockResolvedValue({});
        transport.allEventStores.mockResolvedValue({ IsAuthorized: true, Data: [] });
        transport.startKeepAlive.mockResolvedValue(undefined);

        let completeAttempt!: () => void;
        transport[step].mockImplementationOnce(() => new Promise((resolve, reject) => {
            completeAttempt = () => { if (cancellation) reject(cancellation()); else resolve({}); };
        }));
        client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
            discoveryPatterns: [], logger: { log }
        }));

        const call = client.getEventStores().then(() => undefined, error => error);
        await vi.advanceTimersByTimeAsync(0);
        client.dispose();
        log.mockClear();
        completeAttempt();
        await vi.advanceTimersByTimeAsync(15_000);
        outcome = await call;
    });

    afterEach(() => {
        client.dispose();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('should not start keep-alive', () => transport.startKeepAlive.mock.calls.should.have.lengthOf(0));
    it('should not run connected callbacks', () => vi.mocked(ConnectionLifecycle.prototype.connected).mock.calls.should.have.lengthOf(0));
    it('should not report a connection failure or reconnect', () => log.mock.calls.filter(([entry]) =>
        entry.level === ChronicleLogLevel.Warn).should.have.lengthOf(0));
    it('should reject the caller because the client was disposed', () =>
        (outcome as Error).message.should.equal('ChronicleClient was disposed during connection attempt.'));
});

describe.each([
    ['a connected callback', 'connected'],
    ['the log entry for the established connection', 'log']
] as const)('when %s disposes the client during the initial connect', (_, trigger) => {
    let client: ChronicleClient;
    let outcome: unknown;

    beforeEach(async () => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        transport.resetChannel.mockResolvedValue(undefined);
        transport.connect.mockResolvedValue(undefined);
        transport.getVersionInfo.mockResolvedValue({});
        transport.allEventStores.mockResolvedValue({ IsAuthorized: true, Data: [] });
        transport.startKeepAlive.mockResolvedValue(undefined);
        const connected = vi.spyOn(ConnectionLifecycle.prototype, 'connected');
        if (trigger === 'connected') connected.mockImplementation(async () => client.dispose());
        const log = (entry: ChronicleLogEntry) => {
            if (trigger === 'log' && entry.message === 'Connected to Chronicle kernel') client.dispose();
        };
        client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
            discoveryPatterns: [], logger: { log }
        }));

        const call = client.getEventStores().then(() => undefined, error => error);
        await vi.advanceTimersByTimeAsync(15_000);
        outcome = await call;
    });

    afterEach(() => {
        client.dispose();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('should not call the kernel for the caller', () => transport.allEventStores.mock.calls.should.have.lengthOf(0));
    it('should not start keep-alive after disposal', () =>
        transport.startKeepAlive.mock.calls.should.have.lengthOf(trigger === 'connected' ? 1 : 0));
    it('should reject the caller because the client was disposed', () =>
        (outcome as Error).message.should.equal('ChronicleClient was disposed during connection attempt.'));
});
