// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import * as os from 'os';
import { createLogger } from './logging/createLogger.js';
import { setTelemetryAttribute, recordSafeException } from './telemetry/spanAttributes.js';
import { SpanStatusCode } from '@opentelemetry/api';
import { ChronicleOptions } from './ChronicleOptions.js';
import { OccurrenceLifecycle } from './occurrences/OccurrenceLifecycle.js';
import { refuseClientHostedObservers } from './artifacts/refuseClientHostedObservers.js';
import { ChronicleTlsConnectionFailed } from './connection/ChronicleTlsConnectionFailed.js';
import { ClientObserversRequireKeepAlive } from './connection/ClientObserversRequireKeepAlive.js';
import { ChronicleConnection } from './connection/index.js';
import { IncompatibleChronicleServer } from './connection/IncompatibleChronicleServer.js';
import { OAuthTokenHttpError } from './connection/fetchOAuthAccessToken.js';
import { RejectedChronicleCredentials } from './connection/RejectedChronicleCredentials.js';
import { ensureCommandSuccess, ensureQuerySuccess } from './connection/callResults.js';
import { ConnectionLifecycle } from './connection/ConnectionLifecycle.js';
import { permanentTlsFailureIn, type TlsFailure } from './connection/permanentTlsFailureIn.js';
import { clientVersion } from './connection/clientVersion.js';
import { KernelKeepAlive } from './connection/KernelKeepAlive.js';
import { EventStore } from './EventStore.js';
import { ImplicitSubscriptionContributions } from './eventStoreSubscriptions/ImplicitSubscriptionContributions.js';
import { ImplicitSubscriptions } from './eventStoreSubscriptions/ImplicitSubscriptions.js';
import { FederationEnrollments } from './federation/FederationEnrollments.js';
import { FederationPolicies } from './federation/FederationPolicies.js';
import type { IFederationEnrollments } from './federation/IFederationEnrollments.js';
import type { IFederationPolicies } from './federation/IFederationPolicies.js';
import type { BranchName } from './branches/BranchName.js';
import { EventStoreName } from './EventStoreName.js';
import { EventStoreNamespaceName } from './EventStoreNamespaceName.js';
import { IChronicleClient } from './IChronicleClient.js';
import { RegistrationMode } from './RegistrationMode.js';
import { EventStoreStartupState } from './EventStoreStartupState.js';
import type { EventStoreStartupStatus } from './EventStoreStartupStatus.js';
import { EventStoreStartupTracker } from './EventStoreStartupTracker.js';
import { IEventStore } from './IEventStore.js';
import { ChronicleConventionMetrics } from './Metrics.js';
import { WellKnownTelemetryNames as names } from './WellKnownTelemetryNames.js';
import { observeOperation } from './telemetry/observeOperation.js';
import { runInBackgroundContext } from './telemetry/runInBackgroundContext.js';
import { TypeDiscoverer } from './types/index.js';
import { takeUnregisteredModelBoundMappings } from './types/modelBoundPropertyMetadata.js';
import { reachableReadModelTypes } from './readModels/rootReadModelTypes.js';

const connectionIndicators = [
    'deadline exceeded',
    'unavailable',
    'connection',
    'connectivity',
    'channel',
    'socket',
    'econnrefused',
    'etimedout'
];

const errorCodeOf = (error: unknown): number | undefined => (error as { code?: number })?.code;

/** The time limit of one attempt to connect. */
interface AttemptLimit {
    readonly reached: boolean;
    readonly expired: Promise<never>;
    release: () => void;
}

const isTerminalServerError = (error: unknown): error is IncompatibleChronicleServer | RejectedChronicleCredentials =>
    error instanceof IncompatibleChronicleServer || error instanceof RejectedChronicleCredentials;

/** gRPC status codes DEADLINE_EXCEEDED (4), INTERNAL (13) and UNAVAILABLE (14) are worth a reconnect. */
const hasReconnectableStatusCode = (error: unknown): boolean => [4, 13, 14].includes(Number(errorCodeOf(error) ?? -1));

/**
 * Where a {@link ChronicleClient} reads the time and the jitter of its reconnect waits from.
 * @internal Lets specifications make the waits deterministic.
 */
export interface ChronicleClientTiming {
    /** Returns the current time in milliseconds. */
    now: () => number;

    /** Returns a value in [0, 1) choosing where in the upper half of a wait this one lands. */
    nextJitter: () => number;
}

const defaultTiming: ChronicleClientTiming = { now: () => Date.now(), nextJitter: () => Math.random() };

/**
 * Implements {@link IChronicleClient} by managing a gRPC connection to the
 * Chronicle Kernel via {@link ChronicleConnection}.
 *
 * Create a client by providing {@link ChronicleOptions} configured with a connection string:
 *
 * ```typescript
 * const client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000'));
 * const store = await client.getEventStore('MyStore');
 * await store.eventLog.append('my-entity-id', new MyEvent('data'));
 * client.dispose();
 * ```
 */
export class ChronicleClient implements IChronicleClient {
    private static readonly _healthCheckIntervalMs = 5000;
    private static readonly _maxBackoffMs = 30_000;

    /** How long a session must stay up before losing it starts the wait between session reconnects over. */
    private static readonly _healthySessionMs = 30_000;

    /** Hosted federation enrollment operations on the connected kernel. */
    readonly federation: IFederationEnrollments & Pick<FederationEnrollments, 'configureDial'>;

    /** Hosted federation policies and link status on the connected kernel. */
    readonly federationPolicies: IFederationPolicies;

    private readonly _connection: ChronicleConnection;
    private readonly _stores = new Map<string, EventStore>();
    private readonly _opening = new Map<string, { promise: Promise<EventStore>; eviction: AbortController }>();
    private readonly _startup = new Map<string, EventStoreStartupTracker>();
    private readonly _evicted = new Set<WeakRef<EventStore>>();
    private readonly _occurrenceLifecycles = new Map<string, OccurrenceLifecycle>();
    private readonly _branchNames: Map<string, BranchName> = new Map();
    private readonly _implicitSubscriptions: Map<string, ImplicitSubscriptions> = new Map();
    private readonly _lifecycle = new ConnectionLifecycle();

    private readonly _logger: ReturnType<typeof createLogger>;

    private _watchdogHandle?: ReturnType<typeof setInterval>;
    private _connectOperation?: Promise<void>;
    private _reconnectOperation?: Promise<void>;
    private _discoveryOperation?: Promise<void>;
    private _isDisposed = false;
    private _keepAliveAbortController?: AbortController;
    private _healthCheckInFlight = false;
    private _connectionFailure?: Error;
    private _consecutiveCredentialRejections = 0;
    private readonly _disposeController = new AbortController();
    private _recoveringFrom?: string;
    private _sessionLostCount = 0;
    private _sessionEstablishedAt?: number;

    /**
     * Creates a new {@link ChronicleClient} using the provided options.
     * @param options - The options to configure the client, including the connection string.
     * @param _timing - Internal: where the client reads the time and the jitter of its reconnect waits from.
     */
    constructor(readonly options: ChronicleOptions, private readonly _timing: ChronicleClientTiming = defaultTiming) {
        this._logger = createLogger('@cratis/chronicle/ChronicleClient', options.logger);
        // When TLS is disabled, pass pre-built insecure credentials directly.
        // @cratis/chronicle.contracts ≤15.24.3 always composes call credentials with
        // channel credentials, which gRPC forbids for insecure channels. Passing
        // credentials explicitly bypasses that code path. Remove once a fixed version
        // of chronicle.contracts is released.
        const connectionOptions = options.connectionString.disableTls
            ? { connectionString: options.connectionString, credentials: options.connectionString.createCredentials() }
            : { connectionString: options.connectionString };
        this._connection = new ChronicleConnection({
            ...connectionOptions,
            deferClientCreation: options.skipKeepAlive,
            logger: options.logger,
            maxReceiveMessageSize: options.maxReceiveMessageSize ?? undefined,
            maxSendMessageSize: options.maxSendMessageSize ?? undefined,
            connectTimeout: options.connectTimeout,
            defaultCallDeadline: options.defaultCallDeadline,
            multiplexObservation: options.multiplexObservation,
            authentication: options.authentication
        });

        const federation = async () => {
            await this.ensureConnected();
            return this._connection.federation;
        };
        this.federation = new FederationEnrollments(federation);
        this.federationPolicies = new FederationPolicies(federation);

        this._logger.info('Created Chronicle client', {
            serverAddress: `${options.connectionString.serverAddress.host}:${options.connectionString.serverAddress.port}`,
            disableTls: options.connectionString.disableTls
        });

        if (options.discoveryPatterns.length > 0) {
            runInBackgroundContext(() => {
                this._discoveryOperation = TypeDiscoverer.default.discover(options.discoveryPatterns);
                this._discoveryOperation.catch(error => {
                    this._logger.error('Artifact file discovery failed', { error });
                });
            });
        }

        this._lifecycle.onConnected(async () => {
            if (this._stores.size === 0) {
                this._logger.debug('No event stores cached; nothing to register on connected lifecycle callback', {
                    connectionId: this._lifecycle.connectionId
                });
                return;
            }

            this._logger.info('Connection lifecycle connected; registering artifacts for cached event stores', {
                connectionId: this._lifecycle.connectionId,
                eventStoreCount: this._stores.size
            });

            await Promise.all([...this._stores.values()].map(store => this.registerArtifactsForStore(store, 'connected')));
        });

        this._lifecycle.onDisconnected(async () => {
            for (const [key, startup] of this._startup) {
                if (this._stores.has(key) || this._opening.has(key)) startup.reset(EventStoreStartupState.Connecting);
            }
            this._logger.warn('Connection lifecycle disconnected', {
                connectionId: this._lifecycle.connectionId
            });
        });

        this._lifecycle.onFailed(async () => {
            for (const [key, startup] of this._startup) {
                if (this._stores.has(key) || this._opening.has(key)) startup.reset(EventStoreStartupState.Failed);
            }
        });

        // An observation stream the kernel ended because it no longer knows this connection cannot be fixed
        // by opening it again: reconnect the whole client, which gets a new connection id and re-registers.
        // The lifecycle has already dropped reports about a replaced session. A report about the session a running
        // reconnect is replacing joins it; one about the session that reconnect just opened needs a reconnect of its own.
        this._lifecycle.onReconnectRequested((reason, error) => {
            if (this._isDisposed) return;
            const running = this._reconnectOperation;
            const next = running && this._recoveringFrom !== this._lifecycle.connectionId
                ? running.catch(() => undefined).then(() => this._isDisposed ? undefined : this.reconnect(reason, error))
                : this.reconnect(reason, error);
            void next.catch(failure => this.backgroundConnectionFailed(reason, failure));
        });

        if (!options.skipKeepAlive) this.startConnectionWatchdog();
    }

    /** @inheritdoc */
    async getEventStore(name: string | EventStoreName, namespace?: string | EventStoreNamespaceName,
        registrationMode = this.options.registrationMode ?? RegistrationMode.Inline): Promise<IEventStore> {
        const storeName = typeof name === 'string' ? new EventStoreName(name) : name;
        const namespaceName = await this.resolveNamespaceName(namespace);

        return observeOperation('getEventStore', async span => {
            setTelemetryAttribute(span, 'eventStore', storeName.value);
            setTelemetryAttribute(span, 'namespace', namespaceName.value);
            try {
                const store = await this.withReconnect('get_event_store', () => this.getOrCreateEventStore(storeName, namespaceName, registrationMode));

                ChronicleConventionMetrics.eventStoreRetrievals.add(1, {
                    [names.attributes.eventStore]: storeName.value,
                    [names.attributes.namespace]: namespaceName.value
                });
                span.setStatus({ code: SpanStatusCode.OK });
                return store;
            } catch (error) {
                recordSafeException(span, error);
                this._logger.error('Failed getting event store', {
                    eventStore: storeName.value,
                    namespace: namespaceName.value,
                    error
                });
                throw error;
            } finally {
                span.end();
            }
        });
    }

    private async resolveNamespaceName(namespace: string | EventStoreNamespaceName | undefined): Promise<EventStoreNamespaceName> {
        if (namespace !== undefined) return this.toNamespaceName(namespace);
        const resolver = this.options.namespaceResolver;
        if (!resolver) return EventStoreNamespaceName.default;

        const resolved = await resolver();
        const value = resolved instanceof EventStoreNamespaceName ? resolved.value : resolved;
        if (typeof value !== 'string' || value.trim().length === 0) {
            throw new TypeError('namespaceResolver must return a non-empty namespace name.');
        }
        return this.toNamespaceName(resolved);
    }

    private toNamespaceName(namespace: string | EventStoreNamespaceName | undefined): EventStoreNamespaceName {
        if (namespace === undefined) return EventStoreNamespaceName.default;
        return typeof namespace === 'string' ? new EventStoreNamespaceName(namespace) : namespace;
    }

    /** @inheritdoc */
    getStartupStatus(name: string | EventStoreName, namespace: string | EventStoreNamespaceName,
        registrationMode = this.options.registrationMode ?? RegistrationMode.Inline): EventStoreStartupStatus {
        const key = this.storeKey(name, namespace, registrationMode);
        return (!this._isDisposed ? this._startup.get(key)?.snapshot : undefined) ?? {
            state: EventStoreStartupState.NotStarted, pendingArtifacts: new Set(),
            lastSuccessfulProjectionInteraction: null, oldestOutstandingProjectionCallAge: null
        };
    }

    /** @inheritdoc */
    evictEventStores(): void {
        // The connected callback only registers handles that are still cached. Previously returned handles
        // retain the shared transport; keep only weak references for observation cleanup during client disposal.
        for (const store of this._evicted) if (!store.deref()) this._evicted.delete(store);
        for (const store of this._stores.values()) {
            store.stopOccurrenceDelivery();
            this._evicted.add(new WeakRef(store));
        }
        for (const opening of this._opening.values()) opening.eviction.abort();
        this._stores.clear();
        this._startup.clear();
        this._opening.clear();
    }

    private storeKey(name: string | EventStoreName, namespace: string | EventStoreNamespaceName, mode: RegistrationMode): string {
        return JSON.stringify([name.toString(), namespace.toString(), mode]);
    }

    private getOrCreateEventStore(storeName: EventStoreName, namespaceName: EventStoreNamespaceName, mode: RegistrationMode): Promise<EventStore> {
        const key = this.storeKey(storeName, namespaceName, mode);
        const pending = this._opening.get(key);
        if (pending) return pending.promise;
        const existing = this._stores.get(key);
        if (existing) return this.ensureConnected().then(() => {
            this._logger.verbose('Returning cached event store', { eventStore: storeName.value, namespace: namespaceName.value });
            return existing;
        });

        const startup = new EventStoreStartupTracker();
        this._startup.set(key, startup);
        const eviction = new AbortController();
        const opening = this.createEventStore(storeName, namespaceName, mode, { startup, eviction: eviction.signal }).then(store => {
            if (this._startup.get(key) === startup) this._stores.set(key, store);
            else this._evicted.add(new WeakRef(store));
            return store;
        }).catch((error: unknown) => {
            startup.reset(EventStoreStartupState.Failed);
            throw error;
        }).finally(() => {
            if (this._opening.get(key)?.promise === opening) this._opening.delete(key);
        });
        this._opening.set(key, { promise: opening, eviction });
        return opening;
    }

    private async createEventStore(storeName: EventStoreName, namespaceName: EventStoreNamespaceName, mode: RegistrationMode,
        { startup, eviction }: { startup: EventStoreStartupTracker; eviction: AbortSignal }): Promise<EventStore> {
        await this.ensureConnected();
        if (mode !== RegistrationMode.AtDeployment) {
            this._logger.debug('Ensuring event store exists in kernel', { eventStore: storeName.value });
            ensureCommandSuccess('ensure event store', await this._connection.eventStores.ensureEventStore({ Name: storeName.value }));
        }

        const created = this.instantiateEventStore(storeName, namespaceName);
        // An evicted opening may still return its handle, but it must not deliver occurrences.
        if (eviction.aborted) created.stopOccurrenceDelivery();
        else eviction.addEventListener('abort', () => created.stopOccurrenceDelivery(), { once: true });
        this.configureOccurrenceLifecycle(created, mode);
        created.configureStartup(mode, startup, ChronicleOptions.isShortLivedProcess(this.options));
        created.useScopeOpener((scopedNamespace, branch) => this.openScope(storeName, scopedNamespace, mode, branch));
        let implicitSubscriptions = this._implicitSubscriptions.get(storeName.value);
        if (!implicitSubscriptions) {
            const contributions = new ImplicitSubscriptionContributions(this._connection, storeName.value, created.eventTypes, this.options.programIdentifier);
            this._implicitSubscriptions.set(storeName.value, implicitSubscriptions = new ImplicitSubscriptions(created.subscriptions, this.options.audiences, contributions));
        }
        created.useImplicitSubscriptions(implicitSubscriptions);
        const branchName = this._branchNames.get(`${storeName.value}/${namespaceName.value}`);
        if (branchName) created.runInBranch(branchName);

        try {
            await this.registerArtifactsForStore(created, 'new-store');
            this.assertUsableAfterWait();
            return created;
        } catch (error) {
            created.disposeObservations();
            throw error;
        }
    }

    private configureOccurrenceLifecycle(owner: EventStore, mode: RegistrationMode): void {
        const lifecycle = () => this.occurrenceLifecycle(owner.name.value);
        owner.configureOccurrenceLifecycle(lifecycle, scope => {
            const namespace = scope.namespace === undefined ? EventStoreNamespaceName.default : new EventStoreNamespaceName(scope.namespace);
            const eventStore = namespace.value === owner.namespace.value ? owner : this._stores.get(this.storeKey(owner.name, namespace, mode));
            if (eventStore) return { eventStore, readModels: eventStore.readModels };
            // A lifecycle handler may target an unopened namespace. Bind its context without opening a second
            // registered handle or starting that namespace's ordinary workers.
            const scoped = lifecycle().scopedStore(namespace.value, () => this.instantiateEventStore(owner.name, namespace));
            return { eventStore: scoped, readModels: scoped.readModels };
        });
    }

    private instantiateEventStore(storeName: EventStoreName, namespaceName: EventStoreNamespaceName): EventStore {
        const options = this.options;
        return new EventStore(storeName, namespaceName, this._connection, this._lifecycle, options.defaultSinkTypeId,
            options.clientArtifactsProvider, options.reactorResultHandler, options.artifactActivator, options.readModelNamingPolicy,
            options.telemetry, options.skipKeepAlive, options.defaultGraphSinkTypeId, options.eventEnrichmentProviders, options.concurrencyScopeStrategy,
            options.readModelReactorActivator, options.readModelReactorResultHandler, options.readModelReactorOnError, options.eventTagEnrichers);
    }

    private occurrenceLifecycle(store: string): OccurrenceLifecycle {
        this.assertUsableAfterWait();
        let lifecycle = this._occurrenceLifecycles.get(store);
        if (!lifecycle) this._occurrenceLifecycles.set(store, lifecycle = new OccurrenceLifecycle(store, this._connection, this._lifecycle, this.options));
        return lifecycle;
    }

    /**
     * Opens the event store as seen from within a rehearsal or branch of an event store this client created.
     * @param storeName - The name of the event store the rehearsal or branch belongs to.
     * @param scopedNamespace - The namespace the rehearsal or branch is addressed as.
     * @param branch - The name of a branch, deciding which reactors run in it; undefined for a rehearsal.
     * @returns The event store of the rehearsal or branch.
     */
    private openScope(storeName: EventStoreName, scopedNamespace: string, mode: RegistrationMode, branch?: BranchName): Promise<IEventStore> {
        if (branch) {
            const key = `${storeName.value}/${scopedNamespace}`;
            if (!this._branchNames.has(key)) this._branchNames.set(key, branch);
        }
        return this.getEventStore(storeName, scopedNamespace, mode);
    }

    /** @inheritdoc */
    async getEventStores(): Promise<EventStoreName[]> {
        return observeOperation('getEventStores', async span => {
            try {
                const response = await this.withReconnect('get_event_stores', async () => {
                    await this.ensureConnected();
                    return this._connection.eventStores.allEventStores({});
                });
                const result = ensureQuerySuccess('get event stores', response).map(eventStore => new EventStoreName(eventStore.Name));
                this._logger.verbose('Retrieved event stores from kernel', {
                    count: result.length
                });
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                recordSafeException(span, error);
                this._logger.error('Failed retrieving event stores', {
                    error
                });
                throw error;
            } finally {
                span.end();
            }
        });
    }

    /**
     * Records per-process shutdown before transport disposal. When hosting a shutdown handler, waits for the occurrence
     * to complete, be quarantined, or be skipped. Does nothing for application activations.
     * @param signal - Cancels graceful shutdown if the host cannot keep waiting.
     */
    async stopActivation(signal?: AbortSignal): Promise<void> {
        const pending = new AbortController();
        const scope = signal ? AbortSignal.any([signal, pending.signal]) : pending.signal;
        try {
            await Promise.all([...this._occurrenceLifecycles.values()].map(lifecycle => lifecycle.stopActivation(scope)));
        } finally {
            pending.abort();
        }
    }

    /** @inheritdoc */
    dispose(): void {
        this._isDisposed = true;
        this._disposeController.abort();
        for (const lifecycle of this._occurrenceLifecycles.values()) lifecycle.dispose();
        this._occurrenceLifecycles.clear();
        for (const store of this._stores.values()) store.disposeObservations();
        for (const store of this._evicted) store.deref()?.disposeObservations();
        this._evicted.clear();

        if (this._watchdogHandle) {
            clearInterval(this._watchdogHandle);
            this._watchdogHandle = undefined;
        }

        if (this._lifecycle.isConnected) {
            void this._lifecycle.disconnected(error => {
                this._logger.error('Disconnected lifecycle callback failed during dispose', {
                    error
                });
            });
        }

        this._keepAliveAbortController?.abort();
        this._keepAliveAbortController = undefined;
        this._connection.disconnect();
        this._logger.info('Disposed Chronicle client');
    }

    private async connectWithRetry(): Promise<void> {
        let attempt = 0;
        let tls: { failure: TlsFailure; deadline: number } | undefined;

        while (!this._isDisposed) {
            const limit = tls && this.limitAttempt(tls.deadline);
            try {
                const connecting = this.connectOnce(attempt + 1, limit);
                if (await (limit ? Promise.race([connecting, limit.expired]) : connecting)) return;
                break;
            } catch (error) {
                // An error caused by disposal is not a failed attempt.
                if (this._isDisposed) break;
                // A terminal failure stored meanwhile (for example by an in-flight RPC) ends the loop.
                if (this._connectionFailure) this.endWithStoredFailure();
                const terminal = this.terminalConnectionError(error);
                if (terminal) {
                    this.failConnection(terminal);
                    throw terminal;
                }
                attempt++;
                limit?.release();
                const failure = this.firstConnectionTlsFailure(error);
                if (failure) tls = { failure, deadline: tls?.deadline ?? this._timing.now() + this.options.connectTimeout };
                else if (!limit?.reached) tls = undefined;
                this.assertTimeForFirstConnection(tls);
                const delayMs = await this.backOff(attempt, 'Connection attempt failed, retrying', error, tls?.deadline);
                this._logger.verbose('Backed off before next connection attempt', { attempt, delayMs });
            } finally {
                limit?.release();
            }
            this.assertTimeForFirstConnection(tls);
        }

        throw new Error('ChronicleClient was disposed during connection attempt.');
    }

    /**
     * Makes one attempt to connect.
     * @returns False when the client was disposed or the attempt ran out of time.
     */
    private async connectOnce(attempt: number, limit: AttemptLimit | undefined): Promise<boolean> {
        const stopped = () => limit?.reached === true || this.attemptStopped();
        // Resolve (DNS SRV, when applicable) and select (load balancer strategy) a
        // server address and rebuild the gRPC channel from scratch on every attempt,
        // including the first — so membership and load changes are picked up. Verify
        // the new channel's descriptor before registration or append can produce effects.
        // Disposal can happen during any await; a disposed client starts no keep-alive and runs no callbacks.
        // A terminal failure stored by another path ends the attempt before its next I/O.
        if (stopped()) return false;
        await this._connection.resetChannel();
        if (stopped()) return false;
        await this._connection.connect();
        if (stopped()) return false;

        this._logger.debug('Connecting to Chronicle kernel', { attempt });

        // Probe with a real RPC call. gRPC connects lazily on the first call,
        // so this effectively waits until the channel reaches READY or fails.
        await this._connection.server.getVersionInfo({}, { signal: AbortSignal.timeout(10_000) });
        if (stopped()) return false;
        limit?.release();

        this._consecutiveCredentialRejections = 0;
        this._logger.info('Connected to Chronicle kernel');
        await this.startKernelKeepAlive();
        if (stopped()) return false;
        this._sessionEstablishedAt = this._timing.now();
        await this._lifecycle.connected(error => {
            this._logger.error('Connected lifecycle callback failed', {
                error
            });
        });
        return !stopped();
    }

    /**
     * Finds the TLS failure that ended an attempt of a client that has never been connected. Such a client retries only
     * for `connectTimeout`: long enough for a proxy in front of a starting kernel to present the right certificate. A
     * client that has worked before keeps retrying, and recovers once the certificate does.
     */
    private firstConnectionTlsFailure(error: unknown): TlsFailure | undefined {
        if (this._sessionEstablishedAt !== undefined) return undefined;
        return permanentTlsFailureIn(this._connection.tlsHandshake?.failure) ?? permanentTlsFailureIn(error);
    }

    /** Gives up on a first connection whose TLS setup still does not work at the deadline. */
    private assertTimeForFirstConnection(tls: { failure: TlsFailure; deadline: number } | undefined): void {
        if (!tls || this._isDisposed || this._timing.now() < tls.deadline) return;
        // gRPC keeps connecting on an open channel. The next call opens a new one.
        this._connection.disconnect();
        throw new ChronicleTlsConnectionFailed(tls.failure);
    }

    /**
     * Ends the running attempt at the deadline, whatever it is waiting for, and closes its channel. An attempt whose TLS
     * handshake has completed by then may finish.
     */
    private limitAttempt(deadline: number): AttemptLimit {
        let expire!: (reason: Error) => void;
        const expired = new Promise<never>((_resolve, reject) => { expire = reject; });
        let timer: ReturnType<typeof setTimeout>;
        const limit = { reached: false, expired, release: () => clearTimeout(timer) };
        const wait = () => {
            // A longer delay overflows the timer, which then fires at once, so a longer wait takes several timers.
            timer = setTimeout(end, Math.min(Math.max(0, deadline - this._timing.now()), 2_147_483_647));
        };
        const end = () => {
            if (this._isDisposed) return;
            if (this._timing.now() < deadline) return wait();
            if (this._connection.tlsHandshake?.established) return;
            limit.reached = true;
            this._connection.disconnect();
            expire(new Error('The connection attempt ran out of time.'));
        };
        wait();
        return limit;
    }

    private async validateClientObservers(): Promise<void> {
        if (!this.options.skipKeepAlive || ChronicleOptions.isShortLivedProcess(this.options)) return;
        await this._discoveryOperation;
        refuseClientHostedObservers(this.options.clientArtifactsProvider);
    }

    private async ensureConnected(): Promise<void> {
        if (this._isDisposed) {
            throw new Error('ChronicleClient is disposed. Create a new client instance before making calls.');
        }

        if (this._connectionFailure) throw this._connectionFailure;

        await this.validateClientObservers();

        // Callers arriving during recovery must share its verdict, not create a competing channel.
        if (this._reconnectOperation) await this._reconnectOperation;
        this.assertUsableAfterWait();

        if (this._lifecycle.isConnected) {
            return;
        }

        this._connectOperation ??= runInBackgroundContext(() => this.connectWithRetry()).finally(() => {
            this._connectOperation = undefined;
        });

        await this._connectOperation;
        // The connect this caller waited on can succeed while a terminal failure is stored; never issue an RPC on a failed client.
        this.assertUsableAfterWait();
    }

    /** Throws when the client was disposed or stored a terminal failure while the caller waited. */
    private assertUsableAfterWait(): void {
        if (this._isDisposed) throw new Error('ChronicleClient was disposed during connection attempt.');
        if (this._connectionFailure) throw this._connectionFailure;
    }

    private async reconnect(reason: string, error: unknown): Promise<void> {
        if (this._connectionFailure) throw this._connectionFailure;

        if (!this._reconnectOperation) {
            this._reconnectOperation = runInBackgroundContext(() => this.recoverConnection(reason, error)).finally(() => {
                this._reconnectOperation = undefined;
            });
        }

        await this._reconnectOperation;
    }

    private async recoverConnection(reason: string, error: unknown): Promise<void> {
        this._logger.warn('Reconnecting to Chronicle kernel', {
            reason,
            error
        });

        const recoveringFrom = this._lifecycle.connectionId;
        this._recoveringFrom = recoveringFrom;
        if (this._lifecycle.isConnected) {
            await this._lifecycle.disconnected(disconnectError => {
                this._logger.error('Disconnected lifecycle callback failed', {
                    error: disconnectError
                });
            });
        }

        // The kernel has forgotten the session being replaced, so the next one must never reuse its id.
        if (this._lifecycle.connectionId === recoveringFrom) this._lifecycle.renewConnectionId();

        if (ChronicleClient.isSessionLost(reason)) {
            await this.waitBeforeSessionReconnect(error);
            if (this._isDisposed) return;
            if (this._connectionFailure) this.endWithStoredFailure();
        }

        await this.reconnectWithRetry();
    }

    private static isSessionLost(reason: string): boolean {
        return reason.endsWith('-session-lost');
    }

    /**
     * Keeps a kernel that accepts connections but keeps losing the session right after from causing a hot loop
     * across the whole fleet: every session lost soon after the last one was established waits longer, with jitter,
     * and the wait starts over once a session has stayed up long enough to count as healthy.
     */
    private async waitBeforeSessionReconnect(error: unknown): Promise<void> {
        const establishedAt = this._sessionEstablishedAt;
        if (establishedAt !== undefined && this._timing.now() - establishedAt >= ChronicleClient._healthySessionMs) {
            this._sessionLostCount = 0;
            return;
        }

        this._sessionLostCount++;
        await this.backOff(this._sessionLostCount, 'Session lost soon after connecting, waiting before reconnecting', error);
    }

    private async reconnectWithRetry(): Promise<void> {
        let attempt = 0;
        while (!this._isDisposed) {
            try {
                await this.reconnectOnce(attempt + 1);
                return;
            } catch (reconnectError) {
                if (this._isDisposed) return;
                // A terminal failure stored meanwhile (for example by an in-flight RPC) ends the loop.
                if (this._connectionFailure) this.endWithStoredFailure();
                const terminal = this.terminalConnectionError(reconnectError);
                if (terminal) {
                    this.failConnection(terminal);
                    throw terminal;
                }
                attempt++;
                await this.backOff(attempt, 'Reconnect attempt failed, retrying', reconnectError);
            }
        }
    }

    private async reconnectOnce(attempt: number): Promise<void> {
        if (this.attemptStopped()) return;
        await this._connection.resetChannel();
        if (this.attemptStopped()) return;
        await this._connection.connect();
        if (this.attemptStopped()) return;
        await this._connection.server.getVersionInfo({}, { signal: AbortSignal.timeout(10_000) });
        if (this.attemptStopped()) return;
        this._consecutiveCredentialRejections = 0;
        this._logger.info('Reconnected to Chronicle kernel', { attempt });
        await this.startKernelKeepAlive();
        if (this.attemptStopped()) return;
        this._sessionEstablishedAt = this._timing.now();
        await this._lifecycle.connected(connectedError => {
            this._logger.error('Connected lifecycle callback failed after reconnect', {
                error: connectedError
            });
        });
        this.attemptStopped();
    }

    /**
     * Tells a running connect or reconnect attempt whether to stop: true when the client was disposed, and a throw of the
     * stored terminal failure when the connection failed for good meanwhile, so the attempt does no further I/O.
     */
    private attemptStopped(): boolean {
        if (this._isDisposed) return true;
        if (this._connectionFailure) throw this._connectionFailure;
        return false;
    }

    /**
     * Ends a retry loop with the stored terminal failure. Storing it released the transport, and an attempt stops before
     * any further I/O, so there is nothing more to release.
     */
    private endWithStoredFailure(): never {
        throw this._connectionFailure;
    }

    /**
     * Waits out the exponential backoff for a failed attempt and reports why.
     * The delay is jittered so a fleet of clients that lost the same kernel does
     * not come back in lockstep and knock it over again. With a deadline, the wait takes at most half of the time
     * that is left, which leaves time for another attempt.
     */
    private async backOff(attempt: number, message: string, error: unknown, deadline = Infinity): Promise<number> {
        const ceiling = Math.min(1000 * Math.pow(2, attempt - 1), ChronicleClient._maxBackoffMs);
        const remaining = Math.max(0, deadline - this._timing.now());
        const delayMs = Math.round(Math.min(ceiling / 2 + this._timing.nextJitter() * (ceiling / 2), Math.max(remaining / 2, 100), remaining));

        this._logger.warn(message, {
            attempt,
            delayMs,
            error
        });

        await this.delay(delayMs);
        return delayMs;
    }

    /** Waits for the given time, or until the client is disposed, so a pending wait never outlives the client. */
    private delay(delayMs: number): Promise<void> {
        const signal = this._disposeController.signal;
        if (signal.aborted) return Promise.resolve();
        return new Promise(resolve => {
            const done = () => {
                clearTimeout(timer);
                signal.removeEventListener('abort', done);
                resolve();
            };
            const timer = setTimeout(done, delayMs);
            signal.addEventListener('abort', done, { once: true });
        });
    }

    private async withReconnect<T>(operation: string, action: () => Promise<T>): Promise<T> {
        try {
            return await action();
        } catch (error) {
            const terminal = this.terminalConnectionError(error);
            if (terminal) {
                this.failConnection(terminal);
                throw terminal;
            }
            // A disposed client does not recover; the caller gets the disposal error.
            if (this._isDisposed || !this.shouldReconnect(error)) throw error;

            await this.reconnect(operation, error);
            try {
                return await action();
            } catch (retryError) {
                const retryTerminal = this.terminalConnectionError(retryError);
                if (retryTerminal) {
                    this.failConnection(retryTerminal);
                    throw retryTerminal;
                }
                throw retryError;
            }
        }
    }

    private terminalConnectionError(error: unknown): Error | undefined {
        if (isTerminalServerError(error)) return error;
        const rejection = (error as { code?: number })?.code === 16 &&
            (this.options.connectionString.apiKey || this.hasOAuthCredentialRejection(error));
        this._consecutiveCredentialRejections = rejection ? this._consecutiveCredentialRejections + 1 : 0;
        if (this._consecutiveCredentialRejections === 3) {
            return new RejectedChronicleCredentials(`Chronicle credentials were rejected: ${this.toErrorMessage(error)}`, { cause: error });
        }
        return undefined;
    }

    private hasOAuthCredentialRejection(error: unknown): boolean {
        const tokenError = (error as { tokenFailure?: Error })?.tokenFailure;
        const httpError = tokenError?.cause;
        return httpError instanceof OAuthTokenHttpError && [400, 401].includes(httpError.statusCode) &&
            ['invalid_client', 'unauthorized_client', 'invalid_grant'].includes(httpError.errorCode ?? '');
    }

    private shouldReconnect(error: unknown): boolean {
        if (error instanceof ClientObserversRequireKeepAlive || error instanceof ChronicleTlsConnectionFailed || isTerminalServerError(error)) return false;
        return this.isRejectedAuthentication(error) ||
            hasReconnectableStatusCode(error) ||
            this.mentionsConnectionProblem(error);
    }

    private isRejectedAuthentication(error: unknown): boolean {
        if (errorCodeOf(error) !== 16) return false;
        return !!this.options.connectionString.apiKey || !!(error as { tokenFailure?: Error })?.tokenFailure;
    }

    private mentionsConnectionProblem(error: unknown): boolean {
        const details = String((error as { details?: string })?.details ?? '');
        const combined = `${details} ${this.toErrorMessage(error)}`.toLowerCase();
        return connectionIndicators.some(indicator => combined.includes(indicator));
    }

    private toErrorMessage(error: unknown): string {
        if (error instanceof Error) {
            return error.message;
        }

        return String(error);
    }

    private startConnectionWatchdog(): void {
        this._watchdogHandle = runInBackgroundContext(() => setInterval(() => {
            void this.runHealthCheck().catch(error => this.backgroundConnectionFailed('watchdog-health-check', error));
        }, ChronicleClient._healthCheckIntervalMs));

        this._watchdogHandle.unref?.();
    }

    private get cannotRunHealthCheck(): boolean {
        return this._isDisposed || !this._lifecycle.isConnected || this._healthCheckInFlight;
    }

    private async runHealthCheck(): Promise<void> {
        // A black-holed connection makes the probe itself hang, so without the
        // in-flight guard every tick would stack another one that never returns.
        if (this.cannotRunHealthCheck) {
            return;
        }

        this._healthCheckInFlight = true;
        try {
            await this._connection.server.getVersionInfo({}, { signal: AbortSignal.timeout(10_000) });
            this._logger.verbose('Connection health check passed');
        } catch (error) {
            await this.reconnect('watchdog-health-check', error);
        } finally {
            this._healthCheckInFlight = false;
        }
    }

    private async startKernelKeepAlive(): Promise<void> {
        // dispose() aborts only the controller it sees; one created afterwards would never stop.
        if (this.options.skipKeepAlive || this._isDisposed) return;

        this._keepAliveAbortController?.abort();
        this._keepAliveAbortController = new AbortController();
        const { signal } = this._keepAliveAbortController;

        // Losing the keep-alive means the kernel has stopped counting us as
        // connected, so observers are already being torn down server-side.
        // Reconnecting is the only way back — without this the client sits on a
        // dead session, appends keep working, and reactors never fire again.
        const keepAlive = new KernelKeepAlive(this._connection.connections, (reason, error) => {
            if (this._isDisposed || signal.aborted) {
                return;
            }

            void this.reconnect(reason, error).catch(failure => this.backgroundConnectionFailed(reason, failure));
        }, {}, this.options.logger);

        await keepAlive.start(
            {
                ConnectionId: this._lifecycle.connectionId,
                ClientVersion: clientVersion,
                IsRunningWithDebugger: false,
                ProcessId: process.pid,
                ProcessPath: process.execPath,
                MachineName: os.hostname(),
                ClientType: 'TypeScript'
            },
            signal
        );

        this._logger.info('Client registered with kernel keep-alive mechanism', {
            connectionId: this._lifecycle.connectionId
        });
    }

    private failConnection(error: Error): void {
        // The first terminal failure wins; a caller or attempt rethrowing it is not a new failure to handle again.
        if (this._connectionFailure) return;
        this._connectionFailure = error;
        void this._lifecycle.failed(error, failure => {
            this._logger.error('Failed lifecycle callback failed', { error: failure });
        });
        this.releaseTransport();
    }

    private releaseTransport(): void {
        this._keepAliveAbortController?.abort();
        this._connection.disconnect();
        if (this._watchdogHandle) {
            clearInterval(this._watchdogHandle);
            this._watchdogHandle = undefined;
        }
    }

    private backgroundConnectionFailed(reason: string, error: unknown): void {
        // A disposed client has already released its transport and reports nothing more.
        if (this._isDisposed) return;
        this.failConnection(error instanceof Error ? error : new Error(String(error)));
        this._logger.error('Background connection recovery failed; create a new client after correcting the server', {
            reason,
            error
        });
    }

    private async registerArtifactsForStore(store: EventStore, reason: string): Promise<void> {
        this._logger.debug('Registering artifacts for event store', {
            eventStore: store.name.value,
            namespace: store.namespace.value,
            reason
        });

        if (this._discoveryOperation) {
            await this._discoveryOperation;
        }

        const unregisteredMappings = takeUnregisteredModelBoundMappings(reachableReadModelTypes(this.options.clientArtifactsProvider));
        if (unregisteredMappings.length > 0) {
            this._logger.warn(
                `Standard-decorated model-bound properties were not registered: ${unregisteredMappings.join(', ')}. ` +
                'Add a class-level @fromEvent(...), enable discoveryPatterns, or register the class explicitly before getEventStore(...).',
                { eventStore: store.name.value, namespace: store.namespace.value }
            );
        }

        // A read model stored in an external service is refused until its service exists.
        for (const service of this.options.externalServices) {
            await store.externalServices.register(service.name, service.configure);
        }

        await store.registerArtifacts(reason);

        this._logger.info('Registered artifacts for event store', {
            eventStore: store.name.value,
            namespace: store.namespace.value,
            reason
        });
    }
}
