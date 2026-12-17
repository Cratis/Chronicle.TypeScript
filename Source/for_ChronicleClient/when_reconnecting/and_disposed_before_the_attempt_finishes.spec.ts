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
    startKeepAlive: vi.fn(),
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
        start = transport.startKeepAlive;
    }
}));

describe.each([
    ['getVersionInfo', undefined],
    ['resetChannel', () => new DOMException('Connection was disconnected.', 'AbortError')]
] as const)('when disposing the client during reconnect while %s is pending', (step, cancellation) => {
    let client: ChronicleClient;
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
        client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
            discoveryPatterns: [], logger: { log }
        }));
        await client.getEventStores();

        let completeAttempt!: () => void;
        transport[step].mockImplementationOnce(() => new Promise((resolve, reject) => {
            completeAttempt = () => { if (cancellation) reject(cancellation()); else resolve({}); };
        }));
        transport.lost!('keep-alive-ended', { code: 14 });
        await vi.advanceTimersByTimeAsync(0);
        client.dispose();
        log.mockClear();
        completeAttempt();
        await vi.advanceTimersByTimeAsync(15_000);
    });

    afterEach(() => {
        client.dispose();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('should not restart keep-alive', () => transport.startKeepAlive.mock.calls.should.have.lengthOf(1));
    it('should not run connected callbacks again', () => vi.mocked(ConnectionLifecycle.prototype.connected).mock.calls.should.have.lengthOf(1));
    it('should not report reconnect failure', () => log.mock.calls.filter(([entry]) =>
        entry.level === ChronicleLogLevel.Warn || entry.level === ChronicleLogLevel.Error).should.have.lengthOf(0));
});
