// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createServer, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChronicleConnection } from '../../ChronicleConnection.js';
import { ChronicleServerAddressResolver } from '../../ChronicleServerAddressResolver.js';
import { permanentTlsFailureIn } from '../../permanentTlsFailureIn.js';

describe('when resetting the channel after a failed TLS handshake and the server address cannot be resolved', () => {
    const server = createServer(socket => socket.on('error', () => {}).end('HTTP/1.1 400 Bad Request\r\n\r\n'));
    let connection: ChronicleConnection;
    let failureBeforeReset: string | undefined;

    beforeEach(async () => {
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
        connection = new ChronicleConnection({ connectionString: `chronicle://127.0.0.1:${(server.address() as AddressInfo).port}` });
        await connection.connect().catch(() => {});
        failureBeforeReset = permanentTlsFailureIn(connection.tlsHandshake?.failure)?.code;
        vi.spyOn(ChronicleServerAddressResolver.prototype, 'resolve').mockRejectedValue(new Error('ENOTFOUND'));
        await connection.resetChannel().catch(() => {});
    });

    afterEach(() => {
        connection.dispose();
        server.close();
        vi.restoreAllMocks();
    });

    it('should not report the failure of the previous channel', () => {
        expect(failureBeforeReset).toBe('ERR_SSL_WRONG_VERSION_NUMBER');
        expect(connection.tlsHandshake).toBeUndefined();
    });
});
