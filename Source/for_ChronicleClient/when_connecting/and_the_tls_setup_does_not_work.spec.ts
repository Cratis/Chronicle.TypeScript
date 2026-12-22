// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { ChronicleClient } from '../../ChronicleClient.js';
import { ChronicleOptions } from '../../ChronicleOptions.js';

chai.should();

const transport = vi.hoisted(() => ({
    connect: vi.fn(),
    lost: undefined as ((reason: string, error: unknown) => void) | undefined
}));

vi.mock('../../connection/ChronicleConnection', () => ({
    ChronicleConnection: class {
        resetChannel = async () => {};
        connect = transport.connect;
        disconnect = () => {};
        server = { getVersionInfo: async () => ({}) };
        eventStores = { allEventStores: async () => ({ IsAuthorized: true, Data: [] }) };
    }
}));

vi.mock('../../connection/KernelKeepAlive', () => ({
    KernelKeepAlive: class {
        constructor(_connections: unknown, onLost: (reason: string, error: unknown) => void) {
            transport.lost = onLost;
        }
        start = async () => {};
    }
}));

const unavailable = (cause: string) => Object.assign(new Error('UNAVAILABLE'), {
    code: 14,
    details: `No connection established. Last error: ${cause}. Resolution note: `
});
const untrusted = unavailable('Error: self-signed certificate');

describe('when connecting and the TLS setup does not work', () => {
    let client: ChronicleClient;
    let outcome: { error?: Error; at: number } | undefined;

    function getEventStores(): void {
        const startedAt = Date.now();
        outcome = undefined;
        client.getEventStores().then(
            () => { outcome = { at: Date.now() - startedAt }; },
            error => { outcome = { error, at: Date.now() - startedAt }; });
    }

    beforeEach(() => {
        vi.useFakeTimers();
        transport.connect.mockReset();
        client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000', { discoveryPatterns: [], connectTimeout: 8_000 }));
    });

    afterEach(() => {
        client.dispose();
        vi.useRealTimers();
    });

    it.each([
        'Error: self-signed certificate',
        'Error: unable to verify the first certificate',
        'Error: certificate has expired',
        'Error [ERR_TLS_CERT_ALTNAME_INVALID]: Hostname/IP does not match certificate\'s altnames',
        'TypeError [ERR_INVALID_ARG_VALUE]: The property \'options.servername\'',
        'Error: 80614:error:0A00010B:SSL routines:tls_validate_record_header:wrong version number'
    ])('should reject within the connect timeout and name the cause: %s', async cause => {
        const failure = unavailable(cause);
        transport.connect.mockRejectedValue(failure);
        getEventStores();
        await vi.advanceTimersByTimeAsync(60_000);

        outcome!.at.should.be.at.most(8_000);
        outcome!.error!.message.should.contain(cause);
        outcome!.error!.cause!.should.equal(failure);
    });

    it('should connect when the certificate becomes valid within the connect timeout', async () => {
        transport.connect.mockRejectedValueOnce(untrusted).mockResolvedValue(undefined);
        getEventStores();
        await vi.advanceTimersByTimeAsync(8_000);
        outcome!.should.not.have.property('error');
    });

    it('should try again on the next call', async () => {
        transport.connect.mockRejectedValue(untrusted);
        getEventStores();
        await vi.advanceTimersByTimeAsync(8_000);
        transport.connect.mockResolvedValue(undefined);
        getEventStores();
        await vi.advanceTimersByTimeAsync(0);
        outcome!.should.not.have.property('error');
    });

    it('should keep retrying a kernel that does not answer yet', async () => {
        transport.connect.mockRejectedValue(unavailable('Error: connect ECONNREFUSED 127.0.0.1:35000'));
        getEventStores();
        await vi.advanceTimersByTimeAsync(120_000);
        (outcome === undefined).should.be.true;
        transport.connect.mockResolvedValue(undefined);
        await vi.advanceTimersByTimeAsync(30_000);
        outcome!.should.not.have.property('error');
    });

    it('should keep retrying after a connection that worked is lost', async () => {
        transport.connect.mockResolvedValue(undefined);
        await client.getEventStores();
        transport.connect.mockRejectedValue(untrusted);
        transport.lost!('keep-alive-ended', new Error('connection unavailable'));
        await vi.advanceTimersByTimeAsync(0);
        getEventStores();
        await vi.advanceTimersByTimeAsync(120_000);
        (outcome === undefined).should.be.true;
        transport.connect.mockResolvedValue(undefined);
        await vi.advanceTimersByTimeAsync(30_000);
        outcome!.should.not.have.property('error');
    });
});
