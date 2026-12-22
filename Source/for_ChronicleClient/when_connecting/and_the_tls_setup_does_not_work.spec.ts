// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { ChronicleClient, ChronicleOptions, ChronicleTlsConnectionFailed } from '../../index.js';

chai.should();

const transport = vi.hoisted(() => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    handshake: undefined as { established: boolean; failure?: unknown } | undefined,
    lost: undefined as ((reason: string, error: unknown) => void) | undefined
}));

vi.mock('../../connection/ChronicleConnection', () => ({
    ChronicleConnection: class {
        resetChannel = async () => { transport.handshake = { established: false }; };
        connect = transport.connect;
        disconnect = transport.disconnect;
        get tlsHandshake() { return transport.handshake; }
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
const tlsFailure = (code: string) => Object.assign(new Error('text the server can influence'), { code });

describe('when connecting and the TLS setup does not work', () => {
    const connectTimeout = 8_000;
    let client: ChronicleClient;
    let outcome: { error?: Error; at: number } | undefined;

    const create = (timeout: number, skipKeepAlive = false) => new ChronicleClient(
        ChronicleOptions.fromConnectionString('chronicle://localhost:35000', { discoveryPatterns: [], connectTimeout: timeout, skipKeepAlive }));

    function getEventStores(): void {
        const startedAt = Date.now();
        outcome = undefined;
        client.getEventStores().then(
            () => { outcome = { at: Date.now() - startedAt }; },
            error => { outcome = { error, at: Date.now() - startedAt }; });
    }

    /** Fails the TLS handshake of an attempt, which gRPC then reports as an unavailable server. */
    const failHandshake = (failure: unknown) => async () => {
        transport.handshake = { established: false, failure };
        throw unavailable('the TLS handshake failed');
    };

    beforeEach(() => {
        vi.useFakeTimers();
        transport.connect.mockReset();
        transport.disconnect.mockReset();
        client = create(connectTimeout);
    });

    afterEach(() => {
        client.dispose();
        vi.useRealTimers();
    });

    it.each([
        'DEPTH_ZERO_SELF_SIGNED_CERT',
        'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
        'CERT_HAS_EXPIRED',
        'ERR_TLS_CERT_ALTNAME_INVALID',
        'ERR_INVALID_ARG_VALUE',
        'ERR_SSL_WRONG_VERSION_NUMBER',
        'ERR_SSL_TLSV13_ALERT_CERTIFICATE_REQUIRED'
    ])('should reject at the connect timeout and name only the code: %s', async code => {
        const failure = tlsFailure(code);
        transport.connect.mockImplementation(failHandshake(failure));
        getEventStores();
        await vi.advanceTimersByTimeAsync(connectTimeout - 1);
        (outcome === undefined).should.be.true;
        await vi.advanceTimersByTimeAsync(1);

        outcome!.error!.should.be.instanceOf(ChronicleTlsConnectionFailed);
        outcome!.error!.message.should.equal(`Could not establish a TLS connection to Chronicle or its token endpoint: ${code}`);
        outcome!.error!.cause!.should.equal(failure);
    });

    it('should recognize a TLS failure of the token endpoint', async () => {
        const failure = tlsFailure('CERT_HAS_EXPIRED');
        const tokenFailure = new TypeError('fetch failed', { cause: failure });
        transport.connect.mockRejectedValue(Object.assign(new Error('UNAUTHENTICATED'), { code: 14, tokenFailure }));
        getEventStores();
        await vi.advanceTimersByTimeAsync(connectTimeout);
        outcome!.error!.cause!.should.equal(failure);
    });

    it('should try more than once within a timeout shorter than the first backoff', async () => {
        client.dispose();
        client = create(500);
        transport.connect.mockImplementation(failHandshake(tlsFailure('CERT_HAS_EXPIRED')));
        getEventStores();
        await vi.advanceTimersByTimeAsync(500);
        outcome!.at.should.equal(500);
        transport.connect.mock.calls.length.should.be.greaterThan(1);
    });

    it('should connect when the certificate becomes valid just before the timeout', async () => {
        transport.connect.mockImplementation(failHandshake(tlsFailure('CERT_HAS_EXPIRED')));
        getEventStores();
        await vi.advanceTimersByTimeAsync(connectTimeout - 200);
        transport.connect.mockResolvedValue(undefined);
        await vi.advanceTimersByTimeAsync(200);
        outcome!.should.not.have.property('error');
    });

    it('should reject at the timeout when an attempt waits for something that closing the channel does not end', async () => {
        const failure = tlsFailure('CERT_HAS_EXPIRED');
        transport.connect.mockImplementationOnce(failHandshake(failure)).mockImplementation(() => new Promise(() => {}));
        getEventStores();
        await vi.advanceTimersByTimeAsync(connectTimeout);
        outcome!.at.should.equal(connectTimeout);
        outcome!.error!.cause!.should.equal(failure);
    });

    it('should end a waiting attempt at a timeout longer than one timer can wait', async () => {
        const longTimeout = 2_147_483_647 + 60_000;
        client.dispose();
        // The health watchdog would run a timer every few seconds for the 25 days that pass here.
        client = create(longTimeout, true);
        transport.connect.mockImplementationOnce(failHandshake(tlsFailure('CERT_HAS_EXPIRED'))).mockImplementation(() => new Promise(() => {}));
        getEventStores();
        await vi.advanceTimersByTimeAsync(longTimeout - 1);
        (outcome === undefined).should.be.true;
        await vi.advanceTimersByTimeAsync(1);
        outcome!.at.should.equal(longTimeout);
    });

    it('should let an attempt finish when its TLS handshake has completed by the timeout', async () => {
        transport.connect.mockImplementationOnce(failHandshake(tlsFailure('CERT_HAS_EXPIRED'))).mockImplementation(async () => {
            transport.handshake = { established: true };
            await new Promise(resolve => setTimeout(resolve, connectTimeout));
        });
        getEventStores();
        await vi.advanceTimersByTimeAsync(connectTimeout * 2);
        outcome!.should.not.have.property('error');
    });

    it('should close the channel and stop connecting until the next call', async () => {
        transport.connect.mockImplementation(failHandshake(tlsFailure('CERT_HAS_EXPIRED')));
        getEventStores();
        await vi.advanceTimersByTimeAsync(connectTimeout);
        transport.disconnect.mock.calls.length.should.equal(1);
        const attempts = transport.connect.mock.calls.length;
        await vi.advanceTimersByTimeAsync(120_000);
        transport.connect.mock.calls.length.should.equal(attempts);

        transport.connect.mockResolvedValue(undefined);
        getEventStores();
        await vi.advanceTimersByTimeAsync(0);
        outcome!.should.not.have.property('error');
    });

    it('should start the timeout again after the server was unreachable', async () => {
        const failure = failHandshake(tlsFailure('CERT_HAS_EXPIRED'));
        transport.connect.mockImplementationOnce(failure).mockRejectedValueOnce(unavailable('connect ECONNREFUSED')).mockImplementation(failure);
        getEventStores();
        await vi.advanceTimersByTimeAsync(connectTimeout);
        (outcome === undefined).should.be.true;
        await vi.advanceTimersByTimeAsync(connectTimeout);
        outcome!.should.have.property('error');
    });

    it('should accept a connect timeout that is longer than a timer can wait', async () => {
        client.dispose();
        client = create(4_294_967_295);
        transport.connect.mockImplementationOnce(failHandshake(tlsFailure('CERT_HAS_EXPIRED')))
            .mockImplementation(() => new Promise(resolve => setTimeout(resolve, 5_000)));
        getEventStores();
        await vi.advanceTimersByTimeAsync(10_000);
        outcome!.should.not.have.property('error');
    });

    it('should keep retrying a server that reports an internal error during the handshake', async () => {
        transport.connect.mockImplementation(failHandshake(tlsFailure('ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR')));
        getEventStores();
        await vi.advanceTimersByTimeAsync(120_000);
        (outcome === undefined).should.be.true;
    });

    it.each([
        ['does not answer yet', unavailable('Error: connect ECONNREFUSED 127.0.0.1:35000')],
        ['answers with text about a certificate', unavailable('Error: certificate has expired')]
    ])('should keep retrying a kernel that %s', async (_case, failure) => {
        transport.connect.mockRejectedValue(failure);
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
        transport.connect.mockImplementation(failHandshake(tlsFailure('CERT_HAS_EXPIRED')));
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
