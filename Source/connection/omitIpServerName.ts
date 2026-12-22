// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { isIP } from 'node:net';
import type { ChannelCredentials } from '@grpc/grpc-js';

/** The part of the grpc-js TLS connector that holds the options it passes to `tls.connect`. */
interface TlsConnector {
    connectionOptions?: { host?: string; servername?: string };
}

/**
 * Stops gRPC channel credentials from sending an IP address as the TLS server name, which RFC 6066 does not allow and
 * Node.js 26 refuses. The certificate is still verified against the address, because Node.js falls back to the host.
 *
 * `@grpc/grpc-js` always sends the target host and has no option to leave it out, so this changes its connector.
 * @param credentials - The credentials to change.
 * @returns The same credentials.
 */
export function omitIpServerName(credentials: ChannelCredentials): ChannelCredentials {
    const createSecureConnector = credentials._createSecureConnector;
    // An internal member of grpc-js: without it, connect as grpc-js does on its own.
    if (!createSecureConnector) return credentials;
    credentials._createSecureConnector = (...args) => {
        const connector = createSecureConnector.apply(credentials, args);
        const options = (connector as TlsConnector).connectionOptions;
        if (options?.servername && options.host === options.servername && isIP(options.servername) !== 0) delete options.servername;
        return connector;
    };
    return credentials;
}
