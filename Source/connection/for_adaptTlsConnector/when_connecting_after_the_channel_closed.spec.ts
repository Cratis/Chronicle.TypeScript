// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Socket } from 'node:net';
import type { ChannelCredentials } from '@grpc/grpc-js';
import { describe, expect, it, vi } from 'vitest';
import { adaptTlsConnector, tlsHandshakeOf } from '../adaptTlsConnector.js';

describe('when connecting after the channel closed', () => {
    const handshake = vi.fn(() => new Promise<never>(() => {}));
    const credentials = adaptTlsConnector({
        _createSecureConnector: () => ({ connect: handshake, destroy: () => {} })
    } as unknown as ChannelCredentials);

    it('should close the socket without starting a handshake or recording a failure', async () => {
        const connector = credentials._createSecureConnector({ scheme: 'dns', path: 'localhost' }, {});
        const socket = new Socket();
        connector.destroy();

        await expect(connector.connect(socket)).rejects.toThrow('The channel closed before the TLS handshake.');

        expect(socket.destroyed).toBe(true);
        expect(handshake).not.toHaveBeenCalled();
        expect(tlsHandshakeOf(credentials)).toEqual({ established: false });
    });
});
