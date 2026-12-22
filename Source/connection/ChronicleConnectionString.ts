// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import * as grpc from '@grpc/grpc-js';
import * as tls from 'node:tls';
import { REDACTED, redactConnectionString } from './ConnectionStringDiagnostics.js';
import { formatServerAddress } from './formatServerAddress.js';
import { LoadBalancerMode } from './LoadBalancerMode.js';
import { adaptTlsConnector } from './adaptTlsConnector.js';
import { loadTlsMaterial, type ChronicleTlsMaterial } from './ChronicleTlsMaterial.js';

const DEFAULT_PORT = 35000;
const SRV_SCHEME = 'chronicle+srv';

/**
 * Authentication mode for Chronicle connection.
 */
export enum AuthenticationMode {
    /** No authentication at all (`auth=none`, or a cleartext connection without credentials). */
    None = 'None',
    ClientCredentials = 'ClientCredentials',
    ApiKey = 'ApiKey'
}

/**
 * Represents a server address with host and port.
 */
export interface ChronicleServerAddress {
    host: string;
    port: number;
}

/**
 * Splits a `host1:port1,host2:port2` host list on top-level commas, leaving commas that
 * appear inside IPv6 bracket literals (`[::1]:35000`) intact.
 */
function splitHostList(value: string): string[] {
    const entries: string[] = [];
    let depth = 0;
    let current = '';

    for (const character of value) {
        if (character === '[') {
            depth++;
        } else if (character === ']') {
            depth--;
        }

        if (character === ',' && depth === 0) {
            entries.push(current);
            current = '';
            continue;
        }

        current += character;
    }

    if (current.length > 0) {
        entries.push(current);
    }

    return entries;
}

/**
 * Splits a trimmed `host:port` or `[ipv6]:port` entry into its host and its (possibly empty) port text.
 */
function splitHostAndPort(trimmed: string): { host: string; portPart: string } {
    if (trimmed.startsWith('[')) {
        const closingIndex = trimmed.indexOf(']');
        if (closingIndex === -1) {
            throw new Error(`Invalid server address: ${REDACTED}`);
        }

        return { host: trimmed.slice(1, closingIndex), portPart: trimmed.slice(closingIndex + 1).replace(/^:/, '') };
    }

    const colonIndex = trimmed.lastIndexOf(':');
    return {
        host: colonIndex === -1 ? trimmed : trimmed.slice(0, colonIndex),
        portPart: colonIndex === -1 ? '' : trimmed.slice(colonIndex + 1)
    };
}

/**
 * Splits what follows `://` into the authority (user information and hosts) and the query string.
 * The authority ends at the first '/' or '?'; parsing tolerates an optional trailing slash
 * immediately before the query string this way.
 */
function splitAuthorityAndQuery(rest: string): { authority: string; query: string } {
    const pathIndex = [rest.indexOf('/'), rest.indexOf('?')]
        .filter(index => index >= 0)
        .sort((first, second) => first - second)[0];
    if (pathIndex === undefined) {
        return { authority: rest, query: '' };
    }

    const queryIndex = rest.indexOf('?', pathIndex);
    return { authority: rest.slice(0, pathIndex), query: queryIndex === -1 ? '' : rest.slice(queryIndex + 1) };
}

/**
 * Which credentials a connection string carries, read once.
 */
interface CredentialPresence {
    username: boolean;
    password: boolean;
    apiKey: boolean;
}

/**
 * Chooses the authentication mode for the credentials a connection string carries.
 */
function authenticationModeFor(presence: CredentialPresence): AuthenticationMode {
    const hasClientCredentials = presence.username && presence.password;
    if (hasClientCredentials && presence.apiKey) {
        throw new Error('Cannot specify both username/password and apiKey in the connection string');
    }

    // No credentials at all means the development client credentials.
    const hasNoCredentials = !presence.username && !presence.password && !presence.apiKey;
    if (hasClientCredentials || hasNoCredentials) {
        return AuthenticationMode.ClientCredentials;
    }

    if (presence.apiKey) {
        return AuthenticationMode.ApiKey;
    }

    throw new Error('Incomplete authentication. Provide both username and password, or an apiKey, in the connection string');
}

/**
 * Parses a single `host:port` or `[ipv6]:port` entry, defaulting the port when omitted.
 */
function parseHostAndPort(entry: string): ChronicleServerAddress {
    const { host, portPart } = splitHostAndPort(entry.trim());

    if (host.length === 0) {
        throw new Error(`Invalid server address: ${REDACTED}`);
    }

    if (portPart.length === 0) {
        return { host, port: DEFAULT_PORT };
    }

    const port = Number(portPart);
    if (!Number.isInteger(port)) {
        throw new Error(`Invalid server address: ${REDACTED}`);
    }

    return { host, port };
}

/**
 * Builder for constructing Chronicle connection strings.
 */
export class ChronicleConnectionStringBuilder {
    private static readonly _defaultPort = DEFAULT_PORT;
    private static readonly _usernameKey = 'Username';
    private static readonly _passwordKey = 'Password';
    private static readonly _schemeKey = 'Scheme';
    private static readonly _apiKeyKey = 'apiKey';
    private static readonly _disableTlsKey = 'disableTls';
    private static readonly _skipKeepAliveKey = 'skipKeepAlive';
    private static readonly _authKey = 'auth';
    private static readonly _skipCompatibilityCheckKey = 'skipCompatibilityCheck';
    private static readonly _caCertificatePathKey = 'caCertificatePath';
    private static readonly _validateTlsKey = 'validateTls';
    private static readonly _noAuthenticationValue = 'none';

    /** Every option the builder knows, so a differently cased spelling folds to its canonical one. */
    private static readonly _knownKeys = new Map<string, string>([
        'apiKey', 'auth', 'skipTlsValidation', 'validateTls', 'disableTls', 'skipCompatibilityCheck', 'skipKeepAlive',
        'loadBalancer', 'srvNameServer', 'certificatePath', 'certificatePassword', 'caCertificatePath'
    ].map(key => [key.toLowerCase(), key]));

    /** Options whose value may legitimately hold an at sign, such as a path or a name server. */
    private static readonly _keysThatMayHoldAtSign = new Set([
        'apikey', 'certificatepath', 'certificatepassword', 'cacertificatepath', 'loadbalancer', 'srvnameserver'
    ]);
    private static readonly _skipTlsValidationKey = 'skipTlsValidation';
    private static readonly _certificatePathKey = 'certificatePath';
    private static readonly _certificatePasswordKey = 'certificatePassword';
    private static readonly _loadBalancerKey = 'loadBalancer';
    private static readonly _srvNameServerKey = 'srvNameServer';

    /** The options the builder writes through their own property, so they are not passed through as custom ones. */
    private static readonly _reservedKeys = new Set([
        ChronicleConnectionStringBuilder._usernameKey,
        ChronicleConnectionStringBuilder._passwordKey,
        ChronicleConnectionStringBuilder._schemeKey,
        ChronicleConnectionStringBuilder._apiKeyKey,
        ChronicleConnectionStringBuilder._authKey,
        ChronicleConnectionStringBuilder._skipCompatibilityCheckKey,
        ChronicleConnectionStringBuilder._caCertificatePathKey,
        ChronicleConnectionStringBuilder._disableTlsKey,
        ChronicleConnectionStringBuilder._skipTlsValidationKey,
        ChronicleConnectionStringBuilder._certificatePathKey,
        ChronicleConnectionStringBuilder._certificatePasswordKey,
        ChronicleConnectionStringBuilder._loadBalancerKey,
        ChronicleConnectionStringBuilder._srvNameServerKey
    ]);

    private readonly _properties = new Map<string, string>();
    private _hosts: ChronicleServerAddress[] = [];

    constructor(connectionString?: string) {
        if (connectionString) {
            this.parseConnectionString(connectionString);
        }
    }

    get hosts(): ChronicleServerAddress[] {
        return this._hosts.length > 0 ? this._hosts : [{ host: 'localhost', port: ChronicleConnectionStringBuilder._defaultPort }];
    }

    set hosts(value: ChronicleServerAddress[]) {
        this._hosts = value;
    }

    /**
     * Convenience accessor for the first host in {@link hosts}. Setting it collapses the
     * configuration to that single host, discarding any others previously set via
     * {@link hosts} - the same "single server" reset a plain host/port connection string
     * implies.
     */
    get host(): string {
        return this.hosts[0].host;
    }

    set host(value: string) {
        this._hosts = [{ host: value, port: this.hosts[0].port }];
    }

    /**
     * Convenience accessor for the first host's port in {@link hosts}. Setting it collapses
     * the configuration to that single host, discarding any others previously set via
     * {@link hosts}.
     */
    get port(): number {
        return this.hosts[0].port;
    }

    set port(value: number) {
        this._hosts = [{ host: this.hosts[0].host, port: value }];
    }

    get username(): string | undefined {
        return this._properties.get(ChronicleConnectionStringBuilder._usernameKey);
    }

    set username(value: string | undefined) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._usernameKey, value);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._usernameKey);
    }

    get password(): string | undefined {
        return this._properties.get(ChronicleConnectionStringBuilder._passwordKey);
    }

    set password(value: string | undefined) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._passwordKey, value);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._passwordKey);
    }

    get scheme(): string {
        return this._properties.get(ChronicleConnectionStringBuilder._schemeKey) || 'chronicle';
    }

    set scheme(value: string) {
        this._properties.set(ChronicleConnectionStringBuilder._schemeKey, value);
    }

    /**
     * Whether the connection string uses the DNS SRV lookup scheme (`chronicle+srv://`).
     * Compared case-insensitively, matching {@link scheme}'s own parsing.
     */
    get isSrv(): boolean {
        return this.scheme.toLowerCase() === SRV_SCHEME;
    }

    get authenticationMode(): AuthenticationMode {
        // Read each credential once, in this order, so every check below sees one consistent snapshot.
        const presence: CredentialPresence = {
            username: !!this.username,
            password: !!this.password,
            apiKey: !!this.apiKey
        };

        // Asking for no authentication is deliberate and beats anything else the connection string carries -
        // credentials left in place by a shared configuration must not quietly turn the exchange back on.
        if (this.noAuthentication) {
            return AuthenticationMode.None;
        }

        return authenticationModeFor(presence);
    }

    /**
     * Whether `auth=none` is set: no authentication at all. It wins over any credentials or API key the
     * connection string also carries.
     */
    get noAuthentication(): boolean {
        return this._properties.get(ChronicleConnectionStringBuilder._authKey)?.toLowerCase() === ChronicleConnectionStringBuilder._noAuthenticationValue;
    }

    set noAuthentication(value: boolean) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._authKey, ChronicleConnectionStringBuilder._noAuthenticationValue);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._authKey);
    }

    get apiKey(): string | undefined {
        return this._properties.get(ChronicleConnectionStringBuilder._apiKeyKey);
    }

    set apiKey(value: string | undefined) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._apiKeyKey, value);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._apiKeyKey);
    }

    get disableTls(): boolean {
        return this.booleanOption(ChronicleConnectionStringBuilder._disableTlsKey, false);
    }

    set disableTls(value: boolean) {
        this._properties.set(ChronicleConnectionStringBuilder._disableTlsKey, value.toString());
    }

    /**
     * Whether TLS certificate validation is skipped for the gRPC channel and OAuth token
     * requests. Distinct from {@link disableTls}, which controls whether TLS is used at
     * all. Defaults to `true` unless `validateTls=true` is set in the connection string.
     * An explicit `skipTlsValidation` takes precedence over `validateTls`.
     */
    get skipTlsValidation(): boolean {
        return this.hasExplicitSkipTlsValidation
            ? this.booleanOption(ChronicleConnectionStringBuilder._skipTlsValidationKey, true)
            : !this.booleanOption(ChronicleConnectionStringBuilder._validateTlsKey, false);
    }

    set skipTlsValidation(value: boolean) {
        this._properties.set(ChronicleConnectionStringBuilder._skipTlsValidationKey, value.toString());
    }

    /** Whether {@link skipTlsValidation} was set explicitly, rather than left at its default. */
    get hasExplicitSkipTlsValidation(): boolean {
        return this._properties.has(ChronicleConnectionStringBuilder._skipTlsValidationKey);
    }

    /** Skip the client keep-alive connection for short-lived processes. Defaults to false. */
    get skipKeepAlive(): boolean {
        return this.booleanOption(ChronicleConnectionStringBuilder._skipKeepAliveKey, false);
    }

    set skipKeepAlive(value: boolean) {
        this._properties.set(ChronicleConnectionStringBuilder._skipKeepAliveKey, value.toString());
    }

    get certificatePath(): string | undefined {
        return this._properties.get(ChronicleConnectionStringBuilder._certificatePathKey);
    }

    set certificatePath(value: string | undefined) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._certificatePathKey, value);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._certificatePathKey);
    }

    get certificatePassword(): string | undefined {
        return this._properties.get(ChronicleConnectionStringBuilder._certificatePasswordKey);
    }

    set certificatePassword(value: string | undefined) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._certificatePasswordKey, value);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._certificatePasswordKey);
    }

    /**
     * Whether to skip the server compatibility check on connect (`skipCompatibilityCheck=true`). An escape hatch
     * for a known-safe client and kernel skew; it hides every other incompatibility too.
     */
    get skipCompatibilityCheck(): boolean {
        return this.booleanOption(ChronicleConnectionStringBuilder._skipCompatibilityCheckKey, false);
    }

    set skipCompatibilityCheck(value: boolean) {
        this._properties.set(ChronicleConnectionStringBuilder._skipCompatibilityCheckKey, value.toString());
    }

    /**
     * The path to a PEM file with the certificate authorities the server certificate must chain to, in place of
     * the system trust store (`caCertificatePath=`). Used only when certificate validation is enabled; the file is
     * nevertheless read when the connection is created, so a missing or unreadable file, or one without
     * certificates, fails the connection setup.
     */
    get caCertificatePath(): string | undefined {
        return this._properties.get(ChronicleConnectionStringBuilder._caCertificatePathKey);
    }

    set caCertificatePath(value: string | undefined) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._caCertificatePathKey, value);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._caCertificatePathKey);
    }

    /**
     * The strategy used to select one address from {@link hosts} (or the addresses
     * resolved from a `chronicle+srv://` host) on every connect/reconnect attempt.
     * Defaults to {@link LoadBalancerMode.LeastConnections}.
     */
    get loadBalancer(): LoadBalancerMode {
        const raw = this._properties.get(ChronicleConnectionStringBuilder._loadBalancerKey);
        if (!raw) {
            return LoadBalancerMode.LeastConnections;
        }

        const knownModes = Object.values(LoadBalancerMode) as string[];
        if (!knownModes.includes(raw)) {
            throw new Error(`Unknown loadBalancer strategy '${raw}'. Expected one of: ${knownModes.join(', ')}`);
        }

        return raw as LoadBalancerMode;
    }

    set loadBalancer(value: LoadBalancerMode) {
        this._properties.set(ChronicleConnectionStringBuilder._loadBalancerKey, value);
    }

    /**
     * The `host[:port]` DNS name server used to resolve `chronicle+srv://` SRV records.
     * Defaults to port 53 when no port is given. Undefined uses the system default
     * resolver.
     */
    get srvNameServer(): string | undefined {
        return this._properties.get(ChronicleConnectionStringBuilder._srvNameServerKey);
    }

    set srvNameServer(value: string | undefined) {
        if (value) {
            this._properties.set(ChronicleConnectionStringBuilder._srvNameServerKey, value);
            return;
        }

        this._properties.delete(ChronicleConnectionStringBuilder._srvNameServerKey);
    }

    build(): string {
        if (this.isSrv && this.hosts.length > 1) {
            throw new Error(`${SRV_SCHEME} connection strings support only a single host, found ${this.hosts.length}`);
        }

        let result = `${this.scheme}://`;

        if (this.username) {
            result += encodeURIComponent(this.username);
            if (this.password) {
                result += `:${encodeURIComponent(this.password)}`;
            }
            result += '@';
        }

        result += this.hosts.map(formatServerAddress).join(',');

        const queryParameters = [
            ...this.authenticationQueryParameters(),
            ...this.flagQueryParameters(),
            ...this.certificateQueryParameters(),
            ...this.routingQueryParameters(),
            ...this.customQueryParameters()
        ];

        if (queryParameters.length > 0) {
            result += `?${queryParameters.join('&')}`;
        }

        return result;
    }

    private authenticationQueryParameters(): string[] {
        const queryParameters: string[] = [];
        if (this.apiKey) queryParameters.push(`apiKey=${encodeURIComponent(this.apiKey)}`);
        if (this.noAuthentication) queryParameters.push(`auth=${ChronicleConnectionStringBuilder._noAuthenticationValue}`);
        return queryParameters;
    }

    private flagQueryParameters(): string[] {
        const queryParameters: string[] = [];
        if (this.disableTls) queryParameters.push('disableTls=true');
        if (this.skipCompatibilityCheck) queryParameters.push('skipCompatibilityCheck=true');
        this.appendSkipKeepAlive(queryParameters);
        if (this.hasExplicitSkipTlsValidation) queryParameters.push(`skipTlsValidation=${this.skipTlsValidation}`);
        return queryParameters;
    }

    private certificateQueryParameters(): string[] {
        const queryParameters: string[] = [];
        if (this.certificatePath) queryParameters.push(`certificatePath=${encodeURIComponent(this.certificatePath)}`);
        if (this.certificatePassword) queryParameters.push(`certificatePassword=${encodeURIComponent(this.certificatePassword)}`);
        if (this.caCertificatePath) queryParameters.push(`caCertificatePath=${encodeURIComponent(this.caCertificatePath)}`);
        return queryParameters;
    }

    private routingQueryParameters(): string[] {
        const queryParameters: string[] = [];
        if (this._properties.has(ChronicleConnectionStringBuilder._loadBalancerKey)) {
            queryParameters.push(`loadBalancer=${encodeURIComponent(this.loadBalancer)}`);
        }
        if (this.srvNameServer) queryParameters.push(`srvNameServer=${encodeURIComponent(this.srvNameServer)}`);
        return queryParameters;
    }

    /** The options the builder has no property for, passed through as they were given. */
    private customQueryParameters(): string[] {
        return this.propertiesWithoutSkipKeepAlive()
            .filter(([key]) => !ChronicleConnectionStringBuilder._reservedKeys.has(key))
            .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }

    private booleanOption(key: string, defaultValue: boolean): boolean {
        const raw = this._properties.get(key);
        if (raw === undefined) {
            return defaultValue;
        }

        const normalized = raw.toLowerCase();
        if (normalized === 'true') {
            return true;
        }

        if (normalized === 'false') {
            return false;
        }

        throw new Error(`The value of the '${key}' option is invalid.`);
    }

    private static hasMisplacedAtSign(pair: string): boolean {
        if (!pair.includes('@')) {
            return false;
        }

        const equalsIndex = pair.indexOf('=');
        if (equalsIndex === -1 || pair.indexOf('@') < equalsIndex) {
            return true;
        }

        return !ChronicleConnectionStringBuilder._keysThatMayHoldAtSign.has(decodeURIComponent(pair.slice(0, equalsIndex)).toLowerCase());
    }

    private appendSkipKeepAlive(queryParameters: string[]): void {
        if (this.skipKeepAlive) queryParameters.push('skipKeepAlive=true');
    }

    private propertiesWithoutSkipKeepAlive(): [string, string][] {
        return [...this._properties].filter(([key]) => key !== ChronicleConnectionStringBuilder._skipKeepAliveKey);
    }

    private parseConnectionString(connectionString: string): void {
        const lowerCased = connectionString.toLowerCase();
        if (lowerCased.startsWith('chronicle://') || lowerCased.startsWith(`${SRV_SCHEME}://`)) {
            this.parseUrl(connectionString);
        }
    }

    private parseUrl(value: string): void {
        try {
            const schemeSeparatorIndex = value.indexOf('://');
            const scheme = value.slice(0, schemeSeparatorIndex);
            this.scheme = scheme;

            const rest = value.slice(schemeSeparatorIndex + 3);

            const { authority, query } = splitAuthorityAndQuery(rest);

            const pairs = query.length === 0 ? [] : query.split('&');
            ChronicleConnectionStringBuilder.rejectMisplacedAtSign(pairs);

            this.applyAuthority(authority);

            // Percent-decoding only: a literal '+' stays a plus, like the .NET client, and the value is decoded once.
            this.applyQueryOptions(pairs);
        } catch (error) {
            throw new Error(`Invalid Chronicle connection string: ${error}`);
        }
    }

    /**
     * An at sign in the query means the user information held a separator that was not percent-encoded
     * and spilled into it - unless the option is one that may hold one.
     */
    private static rejectMisplacedAtSign(pairs: string[]): void {
        if (pairs.some(pair => ChronicleConnectionStringBuilder.hasMisplacedAtSign(pair))) {
            throw new Error('The user information must be percent-encoded: it contains a separator');
        }
    }

    /**
     * Sets the user information and the hosts of the authority, allowing a single host only for the SRV scheme.
     */
    private applyAuthority(authority: string): void {
        // The userinfo separator is the LAST '@' in the authority, so a host portion never
        // legitimately containing '@' can't be confused for one.
        const separatorIndex = authority.lastIndexOf('@');
        if (separatorIndex >= 0) {
            const parts = authority.slice(0, separatorIndex).split(':');
            this.username = decodeURIComponent(parts[0]);
            if (parts.length > 1) {
                this.password = decodeURIComponent(parts[1]);
            }
        }

        const hosts = splitHostList(authority.slice(separatorIndex + 1)).map(parseHostAndPort);
        if (this.isSrv && hosts.length > 1) {
            throw new Error(`${SRV_SCHEME} connection strings support only a single host, found ${hosts.length}`);
        }
        this.hosts = hosts;
    }

    /** Stores each `key=value` pair as an option, folding a differently cased known key to its canonical spelling. */
    private applyQueryOptions(pairs: string[]): void {
        for (const pair of pairs) {
            const equalsIndex = pair.indexOf('=');
            if (equalsIndex <= 0) {
                continue;
            }

            const key = decodeURIComponent(pair.slice(0, equalsIndex));
            this._properties.set(
                ChronicleConnectionStringBuilder._knownKeys.get(key.toLowerCase()) ?? key,
                decodeURIComponent(pair.slice(equalsIndex + 1)));
        }
    }
}

/**
 * Represents a Chronicle connection string.
 */
export class ChronicleConnectionString {
    static readonly DEVELOPMENT_CLIENT = 'chronicle-dev-client';
    static readonly DEVELOPMENT_CLIENT_SECRET = 'chronicle-dev-secret';
    static readonly Default = new ChronicleConnectionString('chronicle://localhost:35000');
    // skipTlsValidation is omitted and defaults to true in this release, so this connects to the Kernel's self-signed development certificate.
    static readonly Development = new ChronicleConnectionString(
        `chronicle://${ChronicleConnectionString.DEVELOPMENT_CLIENT}:${ChronicleConnectionString.DEVELOPMENT_CLIENT_SECRET}@localhost:35000`
    );

    private readonly _builder: ChronicleConnectionStringBuilder;
    private readonly _serverAddresses: ChronicleServerAddress[];
    private readonly _redacted: string;

    constructor(connectionString: string) {
        this._builder = new ChronicleConnectionStringBuilder(connectionString);
        this._serverAddresses = this._builder.hosts;
        this._redacted = ChronicleConnectionString.redact(connectionString);
    }

    /**
     * Redacts raw connection string text for diagnostics without throwing.
     * @param value - The connection string text.
     * @returns A validated endpoint with masked user info, or the opaque `REDACTED` fallback.
     */
    static redact(value: string): string {
        return redactConnectionString(value, DEFAULT_PORT);
    }

    /** A log-safe form of the connection string, or `REDACTED` if it contains a query or cannot be safely attributed. */
    get redacted(): string {
        return this._redacted;
    }

    /**
     * The connection string's scheme, either `chronicle` or `chronicle+srv`.
     */
    get scheme(): string {
        return this._builder.scheme;
    }

    /**
     * Whether the connection string uses the DNS SRV lookup scheme (`chronicle+srv://`).
     */
    get isSrv(): boolean {
        return this._builder.isSrv;
    }

    /**
     * Convenience accessor for the first entry in {@link serverAddresses}, for callers
     * that only ever expect a single server address.
     */
    get serverAddress(): ChronicleServerAddress {
        return this._serverAddresses[0];
    }

    /**
     * All server addresses parsed from a multi-host `chronicle://` connection string.
     * For `chronicle+srv://` connection strings, this holds the single SRV lookup host,
     * not the resolved addresses - resolve those via {@link ChronicleServerAddressResolver}.
     */
    get serverAddresses(): ChronicleServerAddress[] {
        return this._serverAddresses;
    }

    get username(): string | undefined {
        return this._builder.username;
    }

    get password(): string | undefined {
        return this._builder.password;
    }

    get authenticationMode(): AuthenticationMode {
        return this._builder.authenticationMode;
    }

    get apiKey(): string | undefined {
        return this._builder.apiKey;
    }

    get disableTls(): boolean {
        return this._builder.disableTls;
    }

    /** Whether the client skips the keep-alive connection for short-lived processes. */
    get skipKeepAlive(): boolean {
        return this._builder.skipKeepAlive;
    }

    /** Whether `auth=none` is set: no authentication at all. */
    get noAuthentication(): boolean {
        return this._builder.noAuthentication;
    }

    /** Whether to skip the server compatibility check on connect. */
    get skipCompatibilityCheck(): boolean {
        return this._builder.skipCompatibilityCheck;
    }

    /** The path to a PEM file with the certificate authorities the server certificate must chain to. */
    get caCertificatePath(): string | undefined {
        return this._builder.caCertificatePath;
    }

    /**
     * Whether TLS certificate validation is skipped. See
     * {@link ChronicleConnectionStringBuilder.skipTlsValidation}.
     */
    get skipTlsValidation(): boolean {
        return this._builder.skipTlsValidation;
    }

    /** Whether `skipTlsValidation` was set explicitly in the connection string. */
    get hasExplicitSkipTlsValidation(): boolean {
        return this._builder.hasExplicitSkipTlsValidation;
    }

    get certificatePath(): string | undefined {
        return this._builder.certificatePath;
    }

    get certificatePassword(): string | undefined {
        return this._builder.certificatePassword;
    }

    /**
     * The strategy used to select one server address on every connect/reconnect attempt.
     */
    get loadBalancer(): LoadBalancerMode {
        return this._builder.loadBalancer;
    }

    /**
     * The `host[:port]` DNS name server used to resolve `chronicle+srv://` SRV records.
     */
    get srvNameServer(): string | undefined {
        return this._builder.srvNameServer;
    }

    withCredentials(username: string, password: string): ChronicleConnectionString {
        const builder = new ChronicleConnectionStringBuilder(this.toString());
        builder.username = username;
        builder.password = password;
        builder.noAuthentication = false;
        return new ChronicleConnectionString(builder.build());
    }

    withApiKey(apiKey: string): ChronicleConnectionString {
        const builder = new ChronicleConnectionStringBuilder(this.toString());
        builder.apiKey = apiKey;
        builder.noAuthentication = false;
        return new ChronicleConnectionString(builder.build());
    }

    /**
     * Loads the TLS material the connection string names: the client certificate from `certificatePath` and the
     * certificate authorities from `caCertificatePath`.
     * @throws When a file is missing, unreadable or holds no usable material.
     */
    loadTlsMaterial(): ChronicleTlsMaterial {
        return loadTlsMaterial(this);
    }

    /**
     * Creates the gRPC channel credentials for this connection string.
     * @param tlsMaterial - The TLS material to use. Defaults to loading what the connection string names.
     */
    createCredentials(tlsMaterial: ChronicleTlsMaterial = loadTlsMaterial(this)): grpc.ChannelCredentials {
        if (this.disableTls) {
            return grpc.credentials.createInsecure();
        }

        if (!tlsMaterial.isEmpty) {
            return adaptTlsConnector(grpc.credentials.createFromSecureContext(
                tls.createSecureContext(tlsMaterial.connectOptions(this.skipTlsValidation)),
                { rejectUnauthorized: !this.skipTlsValidation }));
        }

        if (this.skipTlsValidation) {
            // Chronicle generates a self-signed certificate in development, and skipTlsValidation
            // defaults to true so this works without extra configuration. grpc-js has no
            // per-error hook to accept only self-signed/untrusted-root chains the way a
            // finer-grained validator would, so skipTlsValidation bypasses chain validation
            // entirely. Set skipTlsValidation=false for a server with a verifiable certificate.
            return adaptTlsConnector(grpc.credentials.createSsl(null, null, null, { rejectUnauthorized: false }));
        }

        return adaptTlsConnector(grpc.credentials.createSsl());
    }

    /** Returns the complete connection string, including credentials. Do not log it; use {@link redacted} instead. */
    toString(): string {
        return this._builder.build();
    }
}
