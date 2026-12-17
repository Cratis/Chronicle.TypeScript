// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { isIPv6 } from 'node:net';

export const REDACTED = 'REDACTED';

// Keep diagnostic parsing separate from the operational builder. Its permissive parsing can
// discard a path or option, or turn invalid input into an apparently valid default endpoint.
export function redactConnectionString(value: string, defaultPort: number): string {
    if (typeof value !== 'string') return REDACTED;
    try {
        const match = /^(chronicle(?:\+srv)?):\/\/([^/?#]*)$/i.exec(value);
        if (!match) return REDACTED;

        const [, scheme, authority] = match;
        const userInfoEnd = authority.lastIndexOf('@');
        const servers = authority.slice(userInfoEnd + 1).split(',').map(server => server.trim()).filter(Boolean);
        const endpoints = servers.map(server => projectEndpoint(server, defaultPort));
        if (endpoints.length === 0 || endpoints.includes(undefined)) return REDACTED;

        const masked = userInfoEnd === -1 ? '' : maskUserInfo(authority.slice(0, userInfoEnd));
        return `${scheme.toLowerCase()}://${masked}${endpoints.join(',')}`;
    } catch {
        return REDACTED;
    }
}

function maskUserInfo(value: string): string {
    // A non-empty field stays non-empty after URI unescaping. No user info is rendered without a username.
    const [username, password] = value.split(':', 2);
    if (!username) return '';
    return password ? `${REDACTED}:${REDACTED}@` : `${REDACTED}@`;
}

function projectEndpoint(server: string, defaultPort: number): string | undefined {
    const parts = splitEndpoint(server);
    if (!parts) return undefined;

    const [host, portText] = parts;
    const port = portText === '' ? defaultPort : parsePort(portText);
    if (!isKnownHost(host) || !(port >= 1 && port <= 65535)) return undefined;
    // Match .NET's rendered diagnostics, which omit brackets around IPv6 literals.
    return `${host}:${port}`;
}

function splitEndpoint(server: string): [string, string] | undefined {
    if (server.startsWith('[')) {
        const closing = server.indexOf(']');
        return closing === -1 ? undefined : [server.slice(1, closing), server.slice(closing + 1).replace(/^:+/, '')];
    }
    const separator = server.lastIndexOf(':');
    return separator === -1 ? [server, ''] : [server.slice(0, separator), server.slice(separator + 1)];
}

function parsePort(value: string): number {
    const trimmed = value.trim();
    return /^[+-]?[0-9]+$/.test(trimmed) ? Number(trimmed) : NaN;
}

function isKnownHost(host: string): boolean {
    if (host.includes(':')) {
        const zoneStart = host.indexOf('%');
        return zoneStart === -1
            ? isIPv6(host)
            : isIPv6(host.slice(0, zoneStart)) && /^[a-z0-9_.%~-]*$/i.test(host.slice(zoneStart + 1));
    }

    // IPv4 spellings also fit the DNS grammar. Preserve spelling rather than using URL
    // parsing, which can decode or rewrite exactly the input we need to validate here.
    const labels = host.split(/[.\u3002\uff0e\uff61]/);
    if (labels.length > 1 && labels.at(-1) === '') labels.pop();
    return labels.every(isKnownHostLabel);
}

function isKnownHostLabel(label: string): boolean {
    if (!/^[a-z0-9\u00a0-\uffff][a-z0-9_\u00a0-\uffff-]{0,62}$/i.test(label)) return false;
    if (!/[\u00a0-\uffff]/.test(label)) return true;

    // Uri.CheckHostName budgets four units for the IDN prefix and counts code units above 0xff twice.
    const extra = label.match(/[\u0100-\uffff]/g)?.length ?? 0;
    return label.length + extra + 4 <= 63;
}
