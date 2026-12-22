// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { isIP, type Socket } from 'node:net';
import type { ChannelCredentials } from '@grpc/grpc-js';

/** The outcome of the latest TLS handshake made with a set of channel credentials. */
export interface TlsHandshake {
    /** Whether the latest handshake completed. */
    established: boolean;

    /** The error that ended the latest handshake, as Node.js reported it. */
    failure?: unknown;
}

/** The part of the grpc-js TLS connector that holds the options it passes to `tls.connect`. */
interface TlsConnector {
    connectionOptions?: { servername?: string };
}

const handshakes = new WeakMap<ChannelCredentials, TlsHandshake>();

/**
 * Adapts the TLS connector of gRPC channel credentials in three ways that `@grpc/grpc-js` has no option for:
 *
 * - An IP address is not sent as the TLS server name, which RFC 6066 does not allow and Node.js 26 refuses. The
 *   certificate is still verified: against the target name override when there is one, and otherwise against the host.
 * - The outcome of the handshake is kept for {@link tlsHandshakeOf}, because gRPC reports it only as text.
 * - A handshake the server never answers ends when the channel closes. Otherwise its socket stays open.
 * @param credentials - The credentials to adapt.
 * @returns The same credentials.
 */
export function adaptTlsConnector(credentials: ChannelCredentials): ChannelCredentials {
    const createSecureConnector = credentials._createSecureConnector;
    // An internal member of grpc-js: without it, connect as grpc-js does on its own.
    if (!createSecureConnector) return credentials;
    const handshake: TlsHandshake = { established: false };
    handshakes.set(credentials, handshake);
    const failed = (failure: unknown) => Object.assign(handshake, { established: false, failure });
    credentials._createSecureConnector = (...args) => {
        const connector = createSecureConnector.apply(credentials, args);
        const options = (connector as TlsConnector).connectionOptions;
        if (options?.servername && isIP(options.servername) !== 0) delete options.servername;
        const { connect, destroy } = connector;
        const pending = new Set<Socket>();
        let destroyed = false;
        connector.destroy = () => {
            destroyed = true;
            pending.forEach(socket => socket.destroy());
            destroy.call(connector);
        };
        connector.connect = async socket => {
            // The channel can close while gRPC is still opening the TCP connection, which it then hands over anyway.
            if (destroyed) {
                socket.destroy();
                throw new Error('The channel closed before the TLS handshake.');
            }
            pending.add(socket);
            try {
                const connection = await Promise.race([connect.call(connector, socket), closed(socket)]);
                Object.assign(handshake, { established: true, failure: undefined });
                // With TLS 1.3 a server refuses a client certificate only after the client has completed its handshake.
                connection.socket.once('error', error => {
                    if (isTlsAlert(error)) failed(error);
                });
                return connection;
            } catch (error) {
                failed(error);
                throw error;
            } finally {
                pending.delete(socket);
            }
        };
        return connector;
    };
    return credentials;
}

/**
 * Gets the outcome of the latest TLS handshake made with the given credentials.
 * @param credentials - The credentials to look up.
 * @returns The outcome, or undefined for credentials that {@link adaptTlsConnector} has not adapted.
 */
export function tlsHandshakeOf(credentials: ChannelCredentials): TlsHandshake | undefined {
    return handshakes.get(credentials);
}

/** Rejects when the socket closes. An error that closes it is reported first. */
function closed(socket: Socket): Promise<never> {
    return new Promise((_resolve, reject) => socket.once('close',
        () => setImmediate(() => reject(new Error('The connection closed during the TLS handshake.')))));
}

function isTlsAlert(error: unknown): boolean {
    const { code } = (error ?? {}) as { code?: unknown };
    return typeof code === 'string' && code.startsWith('ERR_SSL_') && code.includes('_ALERT_');
}
