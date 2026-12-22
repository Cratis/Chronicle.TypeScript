// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createSecureServer } from 'node:http2';
import { createServer } from 'node:http';
import { connect as connectTcp, createServer as createTcpServer, type AddressInfo } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TLSSocket } from 'node:tls';
import { Client, type ChannelOptions, type ServiceError } from '@grpc/grpc-js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { tlsHandshakeOf } from '../adaptTlsConnector.js';
import { ChronicleConnectionString } from '../ChronicleConnectionString.js';
import { permanentTlsFailureIn } from '../permanentTlsFailureIn.js';

function succeeds(action: () => unknown): boolean {
    try {
        action();
        return true;
    } catch {
        return false;
    }
}

const openSslAvailable = succeeds(() => execFileSync('openssl', ['version'], { stdio: 'ignore' }));
const ipv6Available = Object.values(networkInterfaces()).flat().some(address => address?.address === '::1');

describe.skipIf(!openSslAvailable)('when connecting a gRPC channel over TLS', () => {
    let directory: string;

    beforeAll(() => {
        directory = mkdtempSync(join(tmpdir(), 'chronicle-server-name-'));
        for (const [name, names] of [['addresses', 'DNS:localhost,IP:127.0.0.1,IP:::1'], ['name-only', 'DNS:localhost']]) {
            execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${name}.key`, '-out', `${name}.pem`,
                '-subj', '/CN=server', '-addext', `subjectAltName=${names}`, '-days', '2'], { cwd: directory, stdio: 'ignore' });
        }
    });

    afterAll(() => rmSync(directory, { recursive: true, force: true }));

    /** Calls a TLS server through the connection string's credentials; reports the server name of an accepted connection. */
    async function connect(host: string, certificate: string, options: string, { requestCert = false, channelOptions = {} as ChannelOptions } = {}) {
        const accepted: (string | false | null | undefined)[] = [];
        const server = createSecureServer({
            requestCert,
            rejectUnauthorized: requestCert,
            key: readFileSync(join(directory, `${certificate}.key`)),
            cert: readFileSync(join(directory, `${certificate}.pem`))
        });
        server.on('session', session => {
            accepted.push((session.socket as TLSSocket).servername);
            session.on('error', () => {});
        });
        server.on('stream', stream => {
            stream.respond({ ':status': 200, 'content-type': 'application/grpc', 'grpc-status': '12' }, { endStream: true });
        });
        await new Promise<void>(resolve => server.listen(0, host.replace(/[[\]]/g, ''), resolve));
        const address = `${host}:${(server.address() as AddressInfo).port}`;
        const channelCredentials = new ChronicleConnectionString(`chronicle://${address}?${options}`).createCredentials();
        const client = new Client(address, channelCredentials, channelOptions);
        try {
            const error = await new Promise<ServiceError | null>(resolve => client.makeUnaryRequest<Buffer, Buffer>(
                '/probe/Ping', value => value, value => value, Buffer.alloc(0), { deadline: Date.now() + 5000 }, failure => resolve(failure)));
            const handshake = tlsHandshakeOf(channelCredentials)!;
            return { accepted, code: error?.code, details: error?.details, established: handshake.established, failure: permanentTlsFailureIn(handshake.failure)?.code };
        } finally {
            client.close();
            server.close();
        }
    }

    const validated = (certificate: string) => `validateTls=true&caCertificatePath=${encodeURIComponent(join(directory, `${certificate}.pem`))}`;

    describe.each([
        ['an IPv4 address', '127.0.0.1', true],
        ['an IPv6 address', '[::1]', ipv6Available]
    ] as const)('to %s', (_case, host, available) => {
        it.skipIf(!available)('should connect without a server name while validation is skipped', async () => {
            const { accepted, code, details } = await connect(host, 'addresses', 'validateTls=false');
            expect(code, details).toBe(12);
            expect(accepted.filter(Boolean)).toEqual([]);
        });

        it.skipIf(!available)('should connect when the certificate covers the address', async () => {
            const { accepted, code, details } = await connect(host, 'addresses', validated('addresses'));
            expect(code, details).toBe(12);
            expect(accepted.filter(Boolean)).toEqual([]);
        });

        it.skipIf(!available)('should refuse a trusted certificate that does not cover the address', async () => {
            const { code, established, failure } = await connect(host, 'name-only', validated('name-only'));
            expect(code).toBe(14);
            expect({ established, failure }).toEqual({ established: false, failure: 'ERR_TLS_CERT_ALTNAME_INVALID' });
        });
    });

    it('should verify against an address that overrides the target name without sending it', async () => {
        const { accepted, code, details } = await connect('localhost', 'addresses', validated('addresses'),
            { channelOptions: { 'grpc.ssl_target_name_override': '127.0.0.1' } });
        expect(code, details).toBe(12);
        expect(accepted.filter(Boolean)).toEqual([]);
    });

    it('should refuse a certificate that covers the host but not the address that overrides it', async () => {
        const { code, failure } = await connect('localhost', 'addresses', validated('addresses'),
            { channelOptions: { 'grpc.ssl_target_name_override': '192.0.2.1' } });
        expect(code).toBe(14);
        expect(failure).toBe('ERR_TLS_CERT_ALTNAME_INVALID');
    });

    it('should report a server that requires a client certificate', async () => {
        const { code, established, failure } = await connect('localhost', 'addresses', validated('addresses'), { requestCert: true });
        expect(code).toBe(14);
        expect({ established, failure }).toEqual({ established: false, failure: 'ERR_SSL_TLSV13_ALERT_CERTIFICATE_REQUIRED' });
    });

    it('should close the socket of a handshake the server never answers when the channel closes', async () => {
        let opened!: () => void;
        let ended!: () => void;
        const accepted = new Promise<void>(resolve => { opened = resolve; });
        const disconnected = new Promise<void>(resolve => { ended = resolve; });
        const silent = createTcpServer(socket => {
            socket.on('error', () => {}).on('close', () => ended()).resume();
            opened();
        });
        await new Promise<void>(resolve => silent.listen(0, '127.0.0.1', resolve));
        const address = `127.0.0.1:${(silent.address() as AddressInfo).port}`;
        const client = new Client(address, new ChronicleConnectionString(`chronicle://${address}`).createCredentials());
        client.waitForReady(Date.now() + 5000, () => {});
        await accepted;
        client.close();
        await disconnected;
        silent.close();
    });

    describe('through a proxy', () => {
        const tunnels: string[] = [];
        const proxy = createServer().on('connect', (request, socket) => {
            tunnels.push(request.url!);
            const upstream = connectTcp(Number(request.url!.split(':').at(-1)), '127.0.0.1', () => {
                socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
                upstream.pipe(socket).pipe(upstream);
            });
            upstream.on('error', () => socket.destroy());
            socket.on('error', () => upstream.destroy());
        });

        beforeAll(async () => {
            await new Promise<void>(resolve => proxy.listen(0, '127.0.0.1', resolve));
            vi.stubEnv('grpc_proxy', `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`);
            vi.stubEnv('no_grpc_proxy', '');
            vi.stubEnv('no_proxy', '');
        });

        afterAll(() => {
            vi.unstubAllEnvs();
            proxy.close();
        });

        it('should connect when the certificate covers the address of the server', async () => {
            const { accepted, code, details } = await connect('127.0.0.1', 'addresses', validated('addresses'));
            expect(code, details).toBe(12);
            expect(accepted.filter(Boolean)).toEqual([]);
            expect(tunnels).toHaveLength(1);
        });

        it('should refuse a certificate that does not cover the address of the server', async () => {
            const { code, failure } = await connect('127.0.0.1', 'name-only', validated('name-only'));
            expect(code).toBe(14);
            expect(failure).toBe('ERR_TLS_CERT_ALTNAME_INVALID');
        });
    });

    it('should still send a host name', async () => {
        const { accepted, code, details } = await connect('localhost', 'name-only', validated('name-only'));
        expect(code, details).toBe(12);
        expect(accepted).toEqual(['localhost']);
    });
});
