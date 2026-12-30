// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { isIPv4 } from 'node:net';
import { connectivityState, status, type Channel, type ChannelCredentials, type ChannelOptions } from '@grpc/grpc-js';
import { createLogger } from '../logging/createLogger.js';
import type { IChronicleLogger } from '../logging/IChronicleLogger.js';
import { traceContextMiddleware } from './TraceContextMiddleware.js';
import { runInBackgroundContext } from '../telemetry/runInBackgroundContext.js';
import {
    BranchesDefinition,
    ConnectionServiceDefinition,
    ConstraintsDefinition,
    EventSeedingDefinition,
    EventSequencesDefinition,
    EventSourcesDefinition,
    EventStoresDefinition,
    EventStoreSubscriptionContributionsDefinition,
    EventTypesDefinition,
    CapturesDefinition,
    SecretsDefinition,
    ExternalServicesDefinition,
    FailedPartitionsDefinition,
    FederationDefinition,
    IdentitiesDefinition,
    ImportsDefinition,
    JobsDefinition,
    MaterializedReadModelsDefinition,
    MultiplexedObservationDefinition,
    NamespacesDefinition,
    OccurrencesDefinition,
    ObserversDefinition,
    PatternsDefinition,
    ProjectionsDefinition,
    ReactorsDefinition,
    ReadModelExplorerDefinition,
    ReadModelsDefinition,
    RecommendationsDefinition,
    ReducersDefinition,
    ServerDefinition,
    WebhooksDefinition,
    type ConnectionServiceClient
} from '@cratis/chronicle.contracts';
import { ComplianceDefinition } from '../compliance/ComplianceContracts.js';
import { createChannel, createClientFactory, type ClientFactory } from 'nice-grpc';
import type { CallOptions, ClientMiddleware, ClientMiddlewareCall } from 'nice-grpc-common';
import { ClientError, Metadata } from 'nice-grpc-common';
import { EventStoreSubscriptionsDefinition } from '../eventStoreSubscriptions/contracts.js';
import { tlsHandshakeOf, type TlsHandshake } from './adaptTlsConnector.js';
import { ChronicleConnectionString, type ChronicleServerAddress } from './ChronicleConnectionString.js';
import { ChronicleServerAddressResolver } from './ChronicleServerAddressResolver.js';
import { ChronicleServices } from './ChronicleServices.js';
import './encodeExplicitFalse.js';
import { ChronicleTlsMaterial } from './ChronicleTlsMaterial.js';
import { CompatibilityPreflight } from './CompatibilityPreflight.js';
import { configureCallDeadline, validatedCallDeadline } from './defaultCallDeadline.js';
import { isRetryableRead, retryReadModelCalls } from './retryReadModelCalls.js';
import { formatServerAddress } from './formatServerAddress.js';
import type { ILoadBalancerStrategy } from './ILoadBalancerStrategy.js';
import { createLoadBalancerStrategy } from './LoadBalancerStrategyFactory.js';
import { MultiplexedObservationChannel, type IMultiplexedObservationService } from '../observation/multiplexed/MultiplexedObservationChannel.js';
import { multiplexingReactors, multiplexingReducers, shouldMultiplexObservation } from './MultiplexedObservation.js';
import { ITokenProvider, NoOpTokenProvider, OAuthTokenProvider } from './TokenProvider.js';
import { externalTokenEndpoint } from './ExternalTokenEndpoint.js';
import type { ChronicleAuthenticationOptions } from '../ChronicleAuthenticationOptions.js';

/**
 * Configuration options for Chronicle connection.
 */
export interface ChronicleConnectionOptions {
    /**
     * Do not resolve or select a server, or build the channel, until the first connect()/resetChannel().
     * Used by short-lived clients so nothing touches the network before the caller's first operation.
     */
    deferClientCreation?: boolean;

    /** Optional client-owned diagnostic sink; absent preserves the diag adapter. */
    logger?: IChronicleLogger;

    /**
     * The connection string used to connect to Chronicle.
     */
    connectionString?: string | ChronicleConnectionString;

    /**
     * The host and port of the Chronicle server. Used if connectionString is not provided.
     */
    serverAddress?: string;

    /**
     * Optional gRPC credentials. Defaults to credentials based on the connection string.
     */
    credentials?: ChannelCredentials;

    /**
     * Optional connection timeout in milliseconds. Defaults to 10000.
     */
    connectTimeout?: number;

    /** Default deadline for ordinary unary calls in milliseconds. Infinity disables it. */
    defaultCallDeadline?: number;

    /**
     * Whether reactors and reducers share one multiplexed stream when the kernel supports it. Defaults to true; turn it
     * off to observe with one call per reactor and reducer, as against a kernel that does not advertise the capability.
     */
    multiplexObservation?: boolean;

    /**
     * Optional maximum receive message size in bytes.
     */
    maxReceiveMessageSize?: number;

    /**
     * Optional maximum send message size in bytes.
     */
    maxSendMessageSize?: number;

    /**
     * Optional correlation ID for tracking requests.
     */
    correlationId?: string;

    /**
     * Optional explicit host override for the Chronicle server's token endpoint.
     */
    authority?: string;

    /** Optional external OAuth authority, token endpoint and scope. */
    authentication?: ChronicleAuthenticationOptions;
}

/**
 * Manages the gRPC connection to Chronicle and exposes the generated service clients.
 */
export class ChronicleConnection implements ChronicleServices {
    private _channel!: Channel;
    private readonly _callDeadline: ReturnType<typeof configureCallDeadline>;
    private _closedChannel?: Channel;
    private _tlsHandshake?: TlsHandshake;
    private _services!: ChronicleServices;
    private _connections!: ConnectionServiceClient;
    private _compatibility!: CompatibilityPreflight;
    private readonly _connectionString: ChronicleConnectionString;
    private readonly _tokenProviders = new Map<string, ITokenProvider>();
    private readonly _externalTokenProvider?: ITokenProvider;
    private readonly _addressResolver: ChronicleServerAddressResolver;
    private readonly _loadBalancerStrategy: ILoadBalancerStrategy;
    private readonly _tlsMaterial: ChronicleTlsMaterial;
    private _isConnected = false;
    private _warnedAboutSkippedTlsValidation = false;
    private _clientsReady?: Promise<void>;
    private _transportGeneration = 0;
    private _latestBuild = 0;
    private _disconnectController = new AbortController();
    private _isDisposed = false;

    constructor(private readonly _options: ChronicleConnectionOptions) {
        this._callDeadline = configureCallDeadline(validatedCallDeadline(_options.defaultCallDeadline));
        if (_options.connectionString) {
            this._connectionString = typeof _options.connectionString === 'string'
                ? new ChronicleConnectionString(_options.connectionString)
                : _options.connectionString;
        } else if (_options.serverAddress) {
            this._connectionString = new ChronicleConnectionString(`chronicle://${_options.serverAddress}`);
        } else {
            this._connectionString = ChronicleConnectionString.Default;
        }

        if (!this._connectionString.noAuthentication && !this._connectionString.apiKey && (!!this._connectionString.username !== !!this._connectionString.password)) {
            throw new Error('Connection string must contain both username and password, or neither');
        }

        this._externalTokenProvider = this.createExternalTokenProvider(_options.authentication);
        this._addressResolver = new ChronicleServerAddressResolver();
        // Loaded once, up front: a missing or unreadable certificate file fails the connection setup here rather
        // than on every reconnect - or not at all until validation is switched on.
        this._tlsMaterial = this._connectionString.loadTlsMaterial();
        this._loadBalancerStrategy = createLoadBalancerStrategy(this._connectionString.loadBalancer, this._connectionString.skipTlsValidation, this._tlsMaterial);

        if (!_options.deferClientCreation) {
            this._clientsReady = this.startClientCreation();
            // Building the initial channel is async (address resolution + load balancer
            // selection), so the constructor cannot await it. Real failures still surface to
            // callers that await connect()/resetChannel(); this only prevents an unhandled
            // rejection warning from the fire-and-forget initial build.
            this._clientsReady.catch(() => {});
        }
    }

    /** The diagnostic sink shared by services owned by this connection. */
    get logger(): IChronicleLogger | undefined {
        return this._options.logger;
    }

    get connectionString(): ChronicleConnectionString {
        return this._connectionString;
    }

    get isConnected(): boolean {
        return this._isConnected;
    }

    get branches() {
        return this._services.branches;
    }

    get eventStores() {
        return this._services.eventStores;
    }

    get namespaces() {
        return this._services.namespaces;
    }

    get recommendations() {
        return this._services.recommendations;
    }

    get identities() {
        return this._services.identities;
    }

    get eventSequences() {
        return this._services.eventSequences;
    }

    /** @internal Event-sequence calls whose durable first-writer outcome must not be hidden by a resend. */
    get receiptedEventSequences() {
        return this._services.receiptedEventSequences;
    }

    get eventSources() {
        return this._services.eventSources;
    }

    get eventTypes() {
        return this._services.eventTypes;
    }

    get constraints() {
        return this._services.constraints;
    }

    get observers() {
        return this._services.observers;
    }

    get eventStoreSubscriptions() {
        return this._services.eventStoreSubscriptions;
    }

    get eventStoreSubscriptionContributions() {
        return this._services.eventStoreSubscriptionContributions;
    }

    get failedPartitions() {
        return this._services.failedPartitions;
    }

    get reactors() {
        return this._services.reactors;
    }

    get reducers() {
        return this._services.reducers;
    }

    get projections() {
        return this._services.projections;
    }

    get readModels() {
        return this._services.readModels;
    }

    get readModelExplorer() {
        return this._services.readModelExplorer;
    }

    get materializedReadModels() {
        return this._services.materializedReadModels;
    }

    get jobs() {
        return this._services.jobs;
    }

    get patterns() {
        return this._services.patterns;
    }

    get webhooks() {
        return this._services.webhooks;
    }

    get occurrences() {
        return this._services.occurrences;
    }

    get eventSeeding() {
        return this._services.eventSeeding;
    }

    get server() {
        return this._services.server;
    }

    get compliance() {
        return this._services.compliance;
    }

    get externalServices() {
        return this._services.externalServices;
    }

    get captures() {
        return this._services.captures;
    }

    get secrets() {
        return this._services.secrets;
    }

    get imports() {
        return this._services.imports;
    }

    get federation() {
        return this._services.federation;
    }

    get connections(): ConnectionServiceClient {
        return this._connections;
    }

    /** Gets the server version after verifying this channel's contract, or undefined when skipped. */
    async getKernelVersion(): Promise<string | undefined> {
        await (this._clientsReady ??= this.startClientCreation());
        await this._compatibility.verify();
        return this._compatibility.kernelVersion;
    }

    /**
     * Establishes whether the kernel advertises a capability, after verifying this channel's contract.
     * @param capability - The capability to look for.
     * @returns True when the kernel advertised it; false when it did not, or when the compatibility check is skipped
     * so nothing is known about the kernel.
     */
    async hasKernelCapability(capability: string): Promise<boolean> {
        await (this._clientsReady ??= this.startClientCreation());
        await this._compatibility.verify();
        return this._compatibility.capabilities.includes(capability);
    }

    private async startClientCreation(): Promise<void> {
        const signal = this._disconnectController.signal;
        signal.throwIfAborted();
        let onDisconnect!: () => void;
        const disconnected = new Promise<never>((_resolve, reject) => {
            onDisconnect = () => reject(signal.reason);
            signal.addEventListener('abort', onDisconnect, { once: true });
        });
        try {
            // Reject waiters immediately, even if address resolution or selection is still blocked.
            await Promise.race([runInBackgroundContext(() => this.createClients(signal)), disconnected]);
        } finally {
            signal.removeEventListener('abort', onDisconnect);
        }
    }

    async connect(): Promise<void> {
        const signal = this._disconnectController.signal;
        await (this._clientsReady ??= this.startClientCreation());
        signal.throwIfAborted();
        // The bounded compatibility RPC establishes transport readiness and contract support together.
        await this._compatibility.verify();
        signal.throwIfAborted();
        this._isConnected = true;
    }

    async resetChannel(): Promise<void> {
        this._transportGeneration++;
        this.closeChannel();

        this._isConnected = false;
        this._clientsReady = this.startClientCreation();
        await this._clientsReady;
    }

    async reconnect(): Promise<void> {
        await this.resetChannel();
        await this.connect();
    }

    /**
     * @internal Changes whenever the channel is closed or rebuilt, because a rebuilt channel may reach another server.
     */
    get transportGeneration(): number {
        return this._transportGeneration;
    }

    /**
     * @internal The outcome of the latest TLS handshake on the current channel, when its credentials report it.
     */
    get tlsHandshake(): TlsHandshake | undefined {
        return this._tlsHandshake;
    }

    disconnect(): void {
        this._transportGeneration++;
        this._isConnected = false;
        // _clientsReady is kept: a pending build rejects through the abort, and installed clients stay on the closed
        // channel, so a terminally failed client does not quietly open a new one. resetChannel() replaces it.
        this._disconnectController.abort(new DOMException('Chronicle connection was disconnected.', 'AbortError'));
        if (!this._isDisposed) this._disconnectController = new AbortController();
        this.closeChannel();
    }

    /** Closes the current channel once; disconnecting or disposing again does not close the same channel a second time. */
    private closeChannel(): void {
        const channel = this._channel;
        if (!channel || channel === this._closedChannel) return;
        this._closedChannel = channel;
        try {
            channel.close();
        } catch {
            // Best-effort shutdown.
        }
    }

    dispose(): void {
        this._isDisposed = true;
        this.disconnect();
    }

    private async createClients(signal: AbortSignal): Promise<void> {
        const build = ++this._latestBuild;
        // A failure to find or select a server is not a failure of the previous channel's handshake.
        this._tlsHandshake = undefined;
        // The client decides every resend itself: a resolver-supplied service config could otherwise enable a
        // retry policy that resends an append the kernel already committed, storing it twice.
        const channelOptions: ChannelOptions = {
            'grpc.service_config_disable_resolution': 1,
            'grpc.enable_retries': 0,
            'grpc.service_config': this._callDeadline?.serviceConfig
        };

        if (this._options.maxReceiveMessageSize !== undefined) {
            channelOptions['grpc.max_receive_message_length'] = this._options.maxReceiveMessageSize;
        }

        if (this._options.maxSendMessageSize !== undefined) {
            channelOptions['grpc.max_send_message_length'] = this._options.maxSendMessageSize;
        }

        // Re-resolved (DNS SRV, when applicable) and re-selected (load balancer strategy)
        // on every call, so every connect/reconnect attempt picks up membership and load
        // changes rather than pinning to whatever was selected at startup.
        const candidates = await this._addressResolver.resolve(this._connectionString);
        signal.throwIfAborted();
        this.warnWhenTlsValidationIsSkipped(candidates);
        const selected = await this._loadBalancerStrategy.select(candidates, signal);
        signal.throwIfAborted();
        // A build superseded by a later reset creates no channel and installs nothing; its callers get the newer clients.
        if (build !== this._latestBuild) return this._clientsReady;
        const serverAddress = formatServerAddress(selected);
        const tokenProvider = this.createTokenProvider(selected);
        const credentials = this._options.credentials ?? this._connectionString.createCredentials(this._tlsMaterial);

        this._tlsHandshake = tlsHandshakeOf(credentials);
        this._channel = createChannel(serverAddress, credentials, channelOptions);

        // nice-grpc invokes the last middleware first: auth retries re-enter propagation.
        const clients = createClientFactory();
        const deadlineAwareClients = this._callDeadline ? clients.use(this._callDeadline.middleware) : clients;
        const tracedClients = deadlineAwareClients.use(traceContextMiddleware);
        const authenticate = this.createAuthMiddleware(tokenProvider);
        const factory = tracedClients.use(authenticate);
        // A failed federation write can have an unknown outcome. Authenticate, but never resend it.
        const federationFactory = tracedClients.use(this.createAuthMiddleware(tokenProvider, neverResend));
        this._connections = factory.create(ConnectionServiceDefinition, this._channel);
        this._compatibility = new CompatibilityPreflight(this._connections, this._options.connectTimeout ?? 10_000, this._connectionString.skipCompatibilityCheck);
        const eventSequenceFactory = factory.use(this._compatibility.middleware());
        const observation = this.createObservation(factory.create(ReactorsDefinition, this._channel), factory.create(ReducersDefinition, this._channel),
            () => factory.create(MultiplexedObservationDefinition, this._channel));
        this._services = {
            branches: factory.create(BranchesDefinition, this._channel),
            eventStores: factory.create(EventStoresDefinition, this._channel),
            namespaces: factory.create(NamespacesDefinition, this._channel),
            recommendations: factory.create(RecommendationsDefinition, this._channel),
            identities: factory.create(IdentitiesDefinition, this._channel),
            eventSequences: eventSequenceFactory.create(EventSequencesDefinition, this._channel),
            receiptedEventSequences: tracedClients.use(this.createAuthMiddleware(tokenProvider, neverResend))
                .use(this._compatibility.middleware()).create(EventSequencesDefinition, this._channel),
            eventTypes: factory.create(EventTypesDefinition, this._channel),
            eventSources: factory.create(EventSourcesDefinition, this._channel),
            constraints: factory.create(ConstraintsDefinition, this._channel),
            observers: factory.create(ObserversDefinition, this._channel),
            eventStoreSubscriptions: factory.create(EventStoreSubscriptionsDefinition, this._channel),
            eventStoreSubscriptionContributions: factory.create(EventStoreSubscriptionContributionsDefinition, this._channel),
            failedPartitions: factory.create(FailedPartitionsDefinition, this._channel),
            reactors: observation.reactors,
            reducers: observation.reducers,
            projections: factory.create(ProjectionsDefinition, this._channel),
            ...this.createReadModelClients(tracedClients, this._channel, authenticate, signal),
            readModelExplorer: factory.create(ReadModelExplorerDefinition, this._channel),
            jobs: factory.create(JobsDefinition, this._channel),
            patterns: factory.create(PatternsDefinition, this._channel),
            webhooks: factory.create(WebhooksDefinition, this._channel),
            // Recording an occurrence or an effect receipt can have an unknown outcome. Authenticate, but never resend it.
            occurrences: tracedClients
                .use(this.createAuthMiddleware(tokenProvider, resendUnless(nonResendableOccurrenceCalls)))
                .create(OccurrencesDefinition, this._channel),
            eventSeeding: factory.create(EventSeedingDefinition, this._channel),
            server: factory.create(ServerDefinition, this._channel),
            compliance: factory.create(ComplianceDefinition as any, this._channel) as any,
            externalServices: factory.create(ExternalServicesDefinition, this._channel),
            captures: factory.create(CapturesDefinition, this._channel),
            secrets: factory.create(SecretsDefinition, this._channel),
            imports: factory.create(ImportsDefinition, this._channel),
            federation: federationFactory.create(FederationDefinition, this._channel)
        };
        // Published in the same synchronous step as the channel and clients it identifies.
        this._transportGeneration++;
    }

    private createReadModelClients(
        clients: ClientFactory,
        channel: Channel,
        authenticate: ClientMiddleware,
        disconnectSignal: AbortSignal
    ): Pick<ChronicleServices, 'readModels' | 'materializedReadModels'> {
        const isClosed = () => this._isDisposed || channel.getConnectivityState(false) === connectivityState.SHUTDOWN;
        const factory = clients.use(retryReadModelCalls(authenticate, isClosed, disconnectSignal, this._callDeadline?.timeoutFor));
        return {
            readModels: factory.create(ReadModelsDefinition, channel),
            materializedReadModels: factory.create(MaterializedReadModelsDefinition, channel)
        };
    }

    /**
     * Makes reactors and reducers observe over one multiplexed stream when it is enabled and the kernel advertises it,
     * otherwise with one call each. The choice is made when the first of them observes, after the compatibility
     * check has told what the kernel advertises.
     */
    private createObservation(reactors: ChronicleServices['reactors'], reducers: ChronicleServices['reducers'],
        multiplexedService: () => IMultiplexedObservationService): Pick<ChronicleServices, 'reactors' | 'reducers'> {
        const preflight = this._compatibility;
        let channel: MultiplexedObservationChannel | undefined;
        const select = async () => {
            try {
                await preflight.verify();
            } catch {
                // The failure belongs to the calls that need the check; observing keeps to one call per observer.
                return undefined;
            }
            if (!shouldMultiplexObservation(this._options.multiplexObservation !== false, preflight.capabilities)) return undefined;
            return channel ??= new MultiplexedObservationChannel(multiplexedService(), {}, this._options.logger);
        };
        return { reactors: multiplexingReactors(reactors, select), reducers: multiplexingReducers(reducers, select) };
    }

    private warnWhenTlsValidationIsSkipped(candidates: ChronicleServerAddress[]): void {
        if (this._warnedAboutSkippedTlsValidation) return;
        if (this._connectionString.disableTls || !this._connectionString.skipTlsValidation) return;

        const candidateHosts = candidates.map(candidate => candidate.host);

        // Custom credentials replace the gRPC channel's TLS settings.
        const channelHosts = this._options.credentials ? [] : remoteOnly(candidateHosts);
        const tokenHosts = this.tokenRequestHostsWithSkippedTlsValidation(candidateHosts);
        if (channelHosts.length === 0 && tokenHosts.length === 0) return;

        this._warnedAboutSkippedTlsValidation = true;
        createLogger('@cratis/chronicle/ChronicleConnection', this.logger).warn(
            `TLS certificate validation is disabled for ${describeSkippedTlsScope(channelHosts, tokenHosts)}; any certificate is accepted. ` +
            'Set skipTlsValidation=false once the server certificate is trusted.',
            { hosts: [...new Set([...channelHosts, ...tokenHosts])] });
    }

    /**
     * OAuth uses the same validation setting as the default gRPC credentials. Token requests
     * go to the explicit authority when set, otherwise to the selected server. External OAuth
     * requests always validate TLS, independently of the gRPC channel.
     */
    private tokenRequestHostsWithSkippedTlsValidation(candidateHosts: string[]): string[] {
        if (this._externalTokenProvider || !this.usesClientCredentials()) return [];
        return remoteOnly(this._options.authority ? [new URL(this._options.authority).hostname] : candidateHosts);
    }

    private usesClientCredentials(): boolean {
        return !this._connectionString.noAuthentication && !this._connectionString.apiKey;
    }

    private createExternalTokenProvider(authentication?: ChronicleAuthenticationOptions): ITokenProvider | undefined {
        const endpoint = externalTokenEndpoint(authentication);
        if (!endpoint || !this.usesClientCredentials()) return undefined;
        const { username, password } = this._connectionString;
        const usesDevelopmentCredentials = username === ChronicleConnectionString.DEVELOPMENT_CLIENT &&
            password === ChronicleConnectionString.DEVELOPMENT_CLIENT_SECRET;
        const hasCredentials = username && password;
        if (!hasCredentials || usesDevelopmentCredentials) {
            throw new TypeError('External OAuth2 requires explicit client credentials other than the development credentials');
        }
        return OAuthTokenProvider.forExternalEndpoint(endpoint, username, password);
    }

    private createTokenProvider(selected: ChronicleServerAddress): ITokenProvider {
        const hasUsername = !!this._connectionString.username;
        const hasApiKey = !!this._connectionString.apiKey;

        // Asking for no authentication is deliberate and beats anything else the connection string carries.
        if (this._connectionString.noAuthentication) {
            return new NoOpTokenProvider();
        }

        if (hasApiKey) {
            return new NoOpTokenProvider();
        }

        if (this._externalTokenProvider) return this._externalTokenProvider;

        if (hasUsername) {
            return this.createOAuthTokenProvider(selected, this._connectionString.username!, this._connectionString.password!);
        }

        return this.createOAuthTokenProvider(
            selected,
            ChronicleConnectionString.DEVELOPMENT_CLIENT,
            ChronicleConnectionString.DEVELOPMENT_CLIENT_SECRET
        );
    }

    private createOAuthTokenProvider(selected: ChronicleServerAddress, username: string, password: string): ITokenProvider {
        // Chronicle serves authentication on the selected kernel's port unless an explicit
        // authority overrides it. Cache providers by endpoint across channel resets.
        const serverPort = selected.port;
        let authorityHost: string;
        let authorityPort: number;

        if (this._options.authority) {
            const authority = new URL(this._options.authority);
            authorityHost = authority.hostname;
            authorityPort = authority.port ? parseInt(authority.port, 10) : serverPort;
        } else {
            authorityHost = selected.host;
            authorityPort = serverPort;
        }

        const scheme = this._connectionString.disableTls ? 'http' : 'https';
        const endpoint = `${scheme}://${authorityHost.includes(':') && !authorityHost.startsWith('[') ? `[${authorityHost}]` : authorityHost}:${authorityPort}/connect/token`;
        let provider = this._tokenProviders.get(endpoint);
        if (!provider) {
            provider = new OAuthTokenProvider(endpoint, username, password, this._connectionString.skipTlsValidation, undefined, this._tlsMaterial);
            this._tokenProviders.set(endpoint, provider);
        }
        return provider;
    }

    private createAuthMiddleware(tokenProvider: ITokenProvider, onRejectedCall: RejectedCallHandler = retryUnauthenticated): ClientMiddleware {
        const connectionString = this._connectionString;
        const logger = createLogger('@cratis/chronicle/ChronicleConnection', this.logger);
        const loggedFailures = new WeakSet<Error>();

        return async function* authMiddleware(call, options) {
            let token: string | undefined;
            let tokenFailure: Error | undefined;
            try {
                token = await acquireTokenUnlessAborted(() => tokenProvider.getAccessToken(), options.signal);
            } catch (error) {
                tokenFailure = recordTokenFailure(error, options.signal, loggedFailures, logger);
            }
            if (!token) tokenFailure ??= tokenProvider.lastTokenFailure;

            applyCredentials(options, token, connectionString);

            if (options.signal?.aborted) throw options.signal.reason;
            try {
                return yield* call.next(call.request, options);
            } catch (error) {
                return yield* onRejectedCall(call, error, { options, tokenProvider, token, tokenFailure });
            }
        };
    }
}

/** Keeps only the hosts that are not loopback addresses, without duplicates. */
function remoteOnly(hosts: string[]): string[] {
    return [...new Set(hosts.filter(host => !isLoopbackHost(host)))];
}

/** Describes which connections skip TLS validation, for the warning text. */
function describeSkippedTlsScope(channelHosts: string[], tokenHosts: string[]): string {
    const sameHosts = channelHosts.length === tokenHosts.length && channelHosts.every(host => tokenHosts.includes(host));
    if (sameHosts) return `the gRPC channel and OAuth token requests to ${channelHosts.join(', ')}`;
    return [
        channelHosts.length > 0 ? `the gRPC channel to ${channelHosts.join(', ')}` : undefined,
        tokenHosts.length > 0 ? `OAuth token requests to ${tokenHosts.join(', ')}` : undefined
    ].filter(part => part).join(' and ');
}

/** Converts anything thrown into an `Error`. */
function toError(error: unknown): Error {
    return error instanceof Error ? error : new Error(String(error));
}

/** Throws the abort reason when the call was canceled. */
function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) throw signal.reason;
}

/** Returns a copy of the call metadata with one entry set. */
function withMetadata(metadata: CallOptions['metadata'], key: string, value: string) {
    const copy = metadata ? Metadata(metadata) : Metadata();
    copy.set(key, value);
    return copy;
}

/** Records a failed token acquisition, logging each distinct failure once; rethrows the abort reason on cancellation. */
function recordTokenFailure(error: unknown, signal: AbortSignal | undefined, logged: WeakSet<Error>, logger: ReturnType<typeof createLogger>): Error {
    throwIfAborted(signal);
    const failure = toError(error);
    if (!logged.has(failure)) {
        logged.add(failure);
        logger.warn('Failed to obtain OAuth2 token; sending RPC without authorization', { error: failure });
    }
    return failure;
}

/** Puts the bearer token, or else the API key, on the call options. */
function applyCredentials(options: CallOptions, token: string | undefined, connectionString: ChronicleConnectionString): void {
    if (token) {
        options.metadata = withMetadata(options.metadata, 'authorization', `Bearer ${token}`);
    } else if (connectionString.apiKey && !connectionString.noAuthentication) {
        options.metadata = withMetadata(options.metadata, 'api-key', connectionString.apiKey);
    }
}

/** Whether the call has neither a request nor a response stream, so it can be sent again. */
function isUnaryCall(call: Pick<ClientMiddlewareCall<unknown, unknown>, 'requestStream' | 'responseStream'>): boolean {
    return !call.responseStream && !call.requestStream;
}

/** What the auth middleware knew about the call when it failed. */
interface AuthenticationAttempt {
    options: CallOptions;
    tokenProvider: ITokenProvider;
    token: string | undefined;
    tokenFailure: Error | undefined;
}

/** Handles a call the kernel rejected. */
type RejectedCallHandler = <Request, Response>(
    call: ClientMiddlewareCall<Request, Response>,
    error: unknown,
    attempt: AuthenticationAttempt
) => AsyncGenerator<Response, Response | void, undefined>;

// Writes whose first attempt may have been committed; an automatic resend would report a duplicate as the outcome.
const nonResendableOccurrenceCalls = new Set([OccurrencesDefinition.methods.recordOccurrence,
    OccurrencesDefinition.methods.recordEffectReceipt, OccurrencesDefinition.methods.recordLifecycleOccurrence]
    .map(method => `/${OccurrencesDefinition.fullName}/${method.name}`));

/** Retries unauthenticated calls as usual, except the named methods, which are rejected without being resent. */
function resendUnless(nonResendable: ReadonlySet<string>): RejectedCallHandler {
    return (call, error, attempt) => nonResendable.has(call.method.path) ? rejectWithoutRetry(error, attempt) : retryUnauthenticated(call, error, attempt);
}

function isUnauthenticated(error: unknown): boolean {
    return (error as { code?: number })?.code === status.UNAUTHENTICATED;
}

/** Rethrows a failure without resending the call. An unauthenticated call still refreshes the token, so the caller's own retry can succeed. */
async function* rejectWithoutRetry(error: unknown, { options, tokenProvider, token, tokenFailure }: AuthenticationAttempt): AsyncGenerator<never, never, undefined> {
    if (!isUnauthenticated(error)) throw error;
    if (token) {
        try {
            await acquireTokenUnlessAborted(() => tokenProvider.refresh(), options.signal);
        } catch (refreshError) {
            throwIfAborted(options.signal);
            tokenFailure = toError(refreshError);
        }
    }
    throwUnauthenticated(error, tokenFailure);
}

/** Never resends a rejected call. */
const neverResend: RejectedCallHandler = (_call, error, attempt) => rejectWithoutRetry(error, attempt);

/** Handles a failed call: an unauthenticated unary call is retried once with a refreshed token, other failures are rethrown. */
async function* retryUnauthenticated<Request, Response>(
    call: ClientMiddlewareCall<Request, Response>,
    error: unknown,
    attempt: AuthenticationAttempt
): AsyncGenerator<Response, Response | void, undefined> {
    if (!isUnauthenticated(error)) throw error;
    if (!attempt.token || !isUnaryCall(call)) throwUnauthenticated(error, attempt.tokenFailure);

    const { options } = attempt;
    const refreshed = await refreshForResend(error, attempt);
    try {
        const metadata = withMetadata(options.metadata, 'authorization', `Bearer ${refreshed}`);
        return yield* call.next(call.request, { ...options, metadata });
    } catch (resendError) {
        // A retryable read owns its resend outcome; don't replace it with the earlier authentication error.
        if (isRetryableRead(call)) throw resendError;
        throwIfAborted(options.signal);
        throwUnauthenticated(error, toError(resendError));
    }
}

async function refreshForResend(error: unknown, { options, tokenProvider, tokenFailure }: AuthenticationAttempt): Promise<string> {
    try {
        const refreshed = await acquireTokenUnlessAborted(() => tokenProvider.refresh(), options.signal);
        if (refreshed) return refreshed;
    } catch (refreshError) {
        throwIfAborted(options.signal);
        tokenFailure = toError(refreshError);
    }
    throwUnauthenticated(error, tokenFailure ?? tokenProvider.lastTokenFailure);
}

/** Throws the unauthenticated error, wrapped with the token failure that explains it when there is one. */
function throwUnauthenticated(error: unknown, tokenFailure: Error | undefined): never {
    if (!tokenFailure) throw error;
    const original = error as ClientError;
    const wrapped = new ClientError(original.path, original.code, `${tokenFailure.message}; Chronicle rejected the unauthenticated RPC`);
    Object.defineProperty(wrapped, 'cause', { value: original });
    Object.defineProperty(wrapped, 'tokenFailure', { value: tokenFailure });
    throw wrapped;
}

function isLoopbackHost(host: string): boolean {
    const normalized = host.toLowerCase().replace(/^\[|\]$/g, '');
    return normalized === 'localhost' || normalized === '::1' || (normalized.startsWith('127.') && isIPv4(normalized));
}

/** Stops waiting for a token on cancellation without canceling the shared token request. */
async function acquireTokenUnlessAborted(acquire: () => Promise<string | undefined>, signal?: AbortSignal): Promise<string | undefined> {
    if (signal?.aborted) throw signal.reason;
    if (!signal) return acquire();

    let onAbort!: () => void;
    const aborted = new Promise<never>((_, reject) => {
        onAbort = () => reject(signal.reason);
        signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
        return await Promise.race([acquire(), aborted]);
    } finally {
        signal.removeEventListener('abort', onAbort);
    }
}
