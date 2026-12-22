// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createSecureServer } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TLSSocket } from 'node:tls';
import { Client, type ServiceError } from '@grpc/grpc-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ChronicleConnectionString } from '../ChronicleConnectionString.js';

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
    async function connect(host: string, certificate: string, options: string) {
        const accepted: (string | false | null | undefined)[] = [];
        const server = createSecureServer({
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
        const client = new Client(address, new ChronicleConnectionString(`chronicle://${address}?${options}`).createCredentials());
        try {
            const error = await new Promise<ServiceError | null>(resolve => client.makeUnaryRequest<Buffer, Buffer>(
                '/probe/Ping', value => value, value => value, Buffer.alloc(0), { deadline: Date.now() + 5000 }, failure => resolve(failure)));
            return { accepted, code: error?.code, details: error?.details };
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
            const { code, details } = await connect(host, 'name-only', validated('name-only'));
            expect(code).toBe(14);
            expect(details).toContain('ERR_TLS_CERT_ALTNAME_INVALID');
        });
    });

    it('should still send a host name', async () => {
        const { accepted, code, details } = await connect('localhost', 'name-only', validated('name-only'));
        expect(code, details).toBe(12);
        expect(accepted).toEqual(['localhost']);
    });
});
