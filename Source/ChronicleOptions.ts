// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventTagEnricher } from './events/EventTagEnricher.js';
import { types } from 'node:util';
import { RegistrationMode } from './RegistrationMode.js';
import { validatedCallDeadline } from './connection/defaultCallDeadline.js';
import { DefaultClientArtifactsProvider, IClientArtifactsProvider } from './artifacts/index.js';
import { ChronicleConnectionString } from './connection/index.js';
import { WellKnownSinks } from './sinks/index.js';
import type { ExternalServiceDeclaration } from './externalServices/ExternalServiceDeclaration.js';
import type { ReactorResultHandler } from './reactors/ReactorResultHandler.js';
import type { EventEnrichmentProvider } from './eventSequences/EventEnrichmentProvider.js';
import { ConcurrencyScopeStrategies } from './eventSequences/ConcurrencyScopeStrategies.js';
import type { ConcurrencyScopeStrategy } from './eventSequences/ConcurrencyScopeStrategy.js';
import type { ClientArtifactsActivator } from './artifacts/ClientArtifactsActivator.js';
import type { ReadModelNamingPolicy } from './readModels/ReadModelNamingPolicy.js';
import type { ChronicleTelemetryOptions } from './telemetry/ChronicleTelemetryOptions.js';
import type { IChronicleLogger } from './logging/IChronicleLogger.js';
import type { EventStoreNamespaceResolver } from './EventStoreNamespaceResolver.js';
import type { ChronicleAuthenticationOptions } from './ChronicleAuthenticationOptions.js';

import type { ReadModelReactorActivator } from './readModels/ReadModelReactorActivator.js';
import type { ReadModelReactorResultHandler } from './readModels/ReadModelReactorResultHandler.js';
import type { ReadModelReactorErrorHandler } from './readModels/ReadModelReactorErrorHandler.js';

type ReadModelReactorOptions = {
    readModelReactorActivator?: ReadModelReactorActivator;
    readModelReactorResultHandler?: ReadModelReactorResultHandler;
    readModelReactorOnError?: ReadModelReactorErrorHandler;
};

import type { ActivationScope } from './occurrences/ActivationScope.js';
import type { LifecycleScope } from './occurrences/LifecycleScope.js';

type OccurrenceLifecycleOptions = {
    /** A stable activation identifier, required for application-scoped activations that host lifecycle handlers. */
    activationId?: string;
    /** Defaults to `application`; `perProcess` generates one identity for the running process. */
    activationScope?: ActivationScope;
    /** Defaults to `application`; `allNamespaces` delivers lifecycle occurrences in kernel-returned namespaces. */
    lifecycleScope?: LifecycleScope;
};

type ChronicleOptionsConstructorParams = ReadModelReactorOptions & OccurrenceLifecycleOptions & {
    concurrencyScopeStrategy?: ConcurrencyScopeStrategy;
    namespaceResolver?: EventStoreNamespaceResolver;
    eventEnrichmentProviders?: readonly EventEnrichmentProvider[];
    eventTagEnrichers?: readonly EventTagEnricher[];
    audiences?: Readonly<Record<string, readonly string[]>>;
    telemetry?: ChronicleTelemetryOptions;
    logger?: IChronicleLogger;
    connectionString: ChronicleConnectionString;
    authentication?: ChronicleAuthenticationOptions;
    skipKeepAlive?: boolean;
    registrationMode?: RegistrationMode;
    defaultCallDeadline?: number;
    programIdentifier?: string;
    softwareVersion?: string;
    softwareCommit?: string;
    clientArtifactsProvider?: IClientArtifactsProvider;
    discoveryPatterns?: string[];
    defaultSinkTypeId?: string;
    defaultGraphSinkTypeId?: string;
    reactorResultHandler?: ReactorResultHandler;
    externalServices?: ReadonlyArray<ExternalServiceDeclaration>;
    artifactActivator?: ClientArtifactsActivator;
    readModelNamingPolicy?: ReadModelNamingPolicy;
    maxReceiveMessageSize?: number | null;
    maxSendMessageSize?: number | null;
    connectTimeout?: number;
    multiplexObservation?: boolean;
};

type ChronicleOptionsFactoryParams = ReadModelReactorOptions & OccurrenceLifecycleOptions & {
    authentication?: ChronicleAuthenticationOptions;
    concurrencyScopeStrategy?: ConcurrencyScopeStrategy;
    namespaceResolver?: EventStoreNamespaceResolver;
    eventEnrichmentProviders?: readonly EventEnrichmentProvider[];
    eventTagEnrichers?: readonly EventTagEnricher[];
    audiences?: Readonly<Record<string, readonly string[]>>;
    skipKeepAlive?: boolean;
    registrationMode?: RegistrationMode;
    defaultCallDeadline?: number;
    telemetry?: ChronicleTelemetryOptions;
    logger?: IChronicleLogger;
    clientArtifactsProvider?: IClientArtifactsProvider;
    discoveryPatterns?: string[];
    defaultSinkTypeId?: string;
    defaultGraphSinkTypeId?: string;
    reactorResultHandler?: ReactorResultHandler;
    externalServices?: ReadonlyArray<ExternalServiceDeclaration>;
    artifactActivator?: ClientArtifactsActivator;
    readModelNamingPolicy?: ReadModelNamingPolicy;
    maxReceiveMessageSize?: number | null;
    maxSendMessageSize?: number | null;
    connectTimeout?: number;
    /** Share one stream between all reactors and reducers when the kernel supports it. Defaults to true. */
    multiplexObservation?: boolean;
};

/**
 * Represents configuration options for the Chronicle client.
 */
export class ChronicleOptions {
    /**
     * Resolves the namespace for each getEventStore call without an explicit namespace.
     * Absent uses the default namespace.
     * See {@link EventStoreNamespaceResolver} for the callback's context and failure contract.
     */
    readonly namespaceResolver?: EventStoreNamespaceResolver;

    /** Skip the keep-alive stream and health watchdog for short-lived processes. Either input can enable this. */
    readonly skipKeepAlive: boolean;

    /** Automatic registration mode used unless a store is opened with its own mode. */
    readonly registrationMode: RegistrationMode;

    /** The stable identifier supplied for an application activation. */
    readonly activationId?: string;

    /** Whether the activation identifies a logical deployment or this running process. */
    readonly activationScope: ActivationScope;

    /** Where the kernel records lifecycle occurrences. */
    readonly lifecycleScope: LifecycleScope;

    /** Default deadline for ordinary unary RPCs in milliseconds, or Infinity to disable it. */
    readonly defaultCallDeadline: number;

    /** Per-client telemetry privacy settings. Event source identifiers are omitted by default. */
    readonly telemetry?: ChronicleTelemetryOptions;

    /** Application diagnostic sink. Absent uses the OpenTelemetry diag compatibility adapter. */
    readonly logger?: IChronicleLogger;

    /**
     * The connection string used to connect to the Chronicle Kernel.
     */
    readonly connectionString: ChronicleConnectionString;

    /**
     * The program identifier used in causation metadata.
     */
    readonly programIdentifier: string;

    /**
     * The software version used in causation metadata.
     */
    readonly softwareVersion: string;

    /**
     * The software commit hash used in causation metadata.
     */
    readonly softwareCommit: string;

    /**
     * The provider used for client artifact discovery.
     */
    readonly clientArtifactsProvider: IClientArtifactsProvider;

    /**
     * Glob patterns used to discover artifact files at startup.
     * Patterns prefixed with '!' are treated as exclusions.
     * By default, TypeScript entry files (.ts, .tsx, .mts, .cts) or TypeScript runtimes scan TypeScript sources;
     * compiled JavaScript entry files do not scan (imported modules register their artifacts).
     * Explicit patterns are used regardless of the entry file. Set to an empty array to
     * disable automatic file discovery.
     */
    readonly discoveryPatterns: string[];

    /**
     * The default sink type identifier used when registering projections, reducers and read models.
     * Defaults to {@link WellKnownSinks.MongoDB}. Set to {@link WellKnownSinks.SQL} to persist read
     * models into a SQL database.
     */
    readonly defaultSinkTypeId: string;

    /**
     * The sink type identifier used when registering property graphs, which are stored by a graph sink and not by the
     * sink of document read models. Defaults to {@link WellKnownSinks.Neo4j}. Set to {@link WellKnownSinks.InMemoryGraph}
     * to keep the graph in the kernel's memory.
     */
    readonly defaultGraphSinkTypeId: string;

    /** Optional handler for application-owned reactor returns, installed before observations begin. */
    readonly reactorResultHandler?: ReactorResultHandler;

    /**
     * External services to register with the kernel before any other artifact, on every registration (the first
     * connection and each reconnect). A read model stored in an external service (`@externalServiceSink`) is refused by
     * the kernel unless its service already exists, and artifacts are registered as the event store opens, so the
     * services it needs are declared here. Registering again overwrites, which is what makes that safe.
     */
    readonly externalServices: ReadonlyArray<ExternalServiceDeclaration>;

    /** Separate activation context for read-model deliveries, not appended events. */
    readonly readModelReactorActivator?: ReadModelReactorActivator;
    /** Return true to handle a result, false to use explicit EventForEventSourceId destinations. */
    readonly readModelReactorResultHandler?: ReadModelReactorResultHandler;
    /** Reports non-terminal per-change failures. Errors from this callback are logged. */
    readonly readModelReactorOnError?: ReadModelReactorErrorHandler;

    /** Ordered post-serialization providers for single and batch appends on every event store and sequence. */
    readonly eventEnrichmentProviders: readonly EventEnrichmentProvider[];

    /** Named-tag enrichers in registration order, after the built-in enrichers. */
    readonly eventTagEnrichers: readonly EventTagEnricher[];

    /** Audiences to receive from each source store through implicit subscriptions. */
    readonly audiences: Readonly<Record<string, readonly string[]>>;

    /** Policy for appends without an explicit scope. Defaults to optimistic routing-derived checks. */
    readonly concurrencyScopeStrategy: ConcurrencyScopeStrategy;

    /** Optional per-delivery reactor/reducer activator; absent means one instance per observation stream. */
    readonly artifactActivator?: ClientArtifactsActivator;

    /**
     * Optional policy that names the container (collection, table, or file) each read model is stored in.
     * It changes only the container name sent at registration; read model identifiers are unchanged.
     * Absent means the container is named by the read model identifier. Arc's MongoDB integration
     * reads collections through its own naming policy, so supply a policy that yields the same names.
     */
    readonly readModelNamingPolicy?: ReadModelNamingPolicy;

    /**
     * The largest gRPC message, in bytes, the client accepts from the kernel. Defaults to 100 MB, matching the
     * other Chronicle clients. `null` leaves it at gRPC's own default of 4 MB, which is not recommended.
     */
    readonly maxReceiveMessageSize: number | null;

    /**
     * The largest gRPC message, in bytes, the client sends to the kernel. Defaults to 100 MB, matching the
     * other Chronicle clients. `null` leaves it at gRPC's own default.
     */
    readonly maxSendMessageSize: number | null;

    /**
     * How long, in milliseconds, the client waits for the kernel to answer the compatibility check on each new
     * connection. Defaults to 10 seconds. A kernel that does not answer in time fails the connection attempt,
     * which is retried; the check itself is never skipped by a timeout.
     */
    readonly connectTimeout: number;

    /**
     * Whether reactors and reducers share one multiplexed stream when the kernel advertises support for it. Defaults to
     * true. Turn it off to observe with one call per reactor and reducer. Against a kernel that does not advertise the
     * capability, observers always use one call each.
     */
    readonly multiplexObservation: boolean;

    /** Configures an external token source for client credentials; absent uses the Chronicle server. */
    readonly authentication?: ChronicleAuthenticationOptions;

    private constructor(options: ChronicleOptionsConstructorParams) {
        this.namespaceResolver = options.namespaceResolver;
        this.connectionString = options.connectionString;
        this.authentication = options.authentication && { ...options.authentication };
        this.skipKeepAlive = options.skipKeepAlive === true;
        this.registrationMode = options.registrationMode ?? RegistrationMode.Inline;
        this.activationId = options.activationId;
        this.activationScope = options.activationScope ?? 'application';
        this.lifecycleScope = options.lifecycleScope ?? 'application';
        this.defaultCallDeadline = validatedCallDeadline(options.defaultCallDeadline);
        this.programIdentifier = options.programIdentifier ?? 'Unknown';
        this.softwareVersion = options.softwareVersion ?? '0.0.0';
        this.softwareCommit = options.softwareCommit ?? 'Unknown';
        this.clientArtifactsProvider = options.clientArtifactsProvider ?? DefaultClientArtifactsProvider.default;
        this.discoveryPatterns = options.discoveryPatterns ?? ChronicleOptions.defaultDiscoveryPatterns();
        this.defaultSinkTypeId = options.defaultSinkTypeId ?? WellKnownSinks.MongoDB;
        this.defaultGraphSinkTypeId = options.defaultGraphSinkTypeId ?? WellKnownSinks.Neo4j;
        this.reactorResultHandler = options.reactorResultHandler;
        this.externalServices = [...(options.externalServices ?? [])];
        this.readModelReactorActivator = options.readModelReactorActivator;
        this.readModelReactorResultHandler = options.readModelReactorResultHandler;
        this.readModelReactorOnError = options.readModelReactorOnError;
        this.eventEnrichmentProviders = [...(options.eventEnrichmentProviders ?? [])];
        this.eventTagEnrichers = [...(options.eventTagEnrichers ?? [])];
        this.audiences = Object.fromEntries(Object.entries(options.audiences ?? {}).map(([store, values]) => [store, [...values]]));
        this.concurrencyScopeStrategy = options.concurrencyScopeStrategy ?? ConcurrencyScopeStrategies.optimistic;
        this.artifactActivator = options.artifactActivator;
        this.readModelNamingPolicy = options.readModelNamingPolicy;
        this.maxReceiveMessageSize = options.maxReceiveMessageSize === undefined ? ChronicleOptions.defaultMaxMessageSize : options.maxReceiveMessageSize;
        this.maxSendMessageSize = options.maxSendMessageSize === undefined ? ChronicleOptions.defaultMaxMessageSize : options.maxSendMessageSize;
        this.connectTimeout = ChronicleOptions.validConnectTimeout(options.connectTimeout ?? ChronicleOptions.defaultConnectTimeout);
        this.multiplexObservation = options.multiplexObservation !== false;
        ChronicleOptions.validateTelemetry(options.telemetry);
        this.telemetry = options.telemetry;
        this.logger = options.logger;
    }

    private static validConnectTimeout(connectTimeout: number): number {
        // AbortSignal.timeout accepts only whole milliseconds that fit an unsigned 32-bit integer.
        const isSupportedTimeout = Number.isInteger(connectTimeout) && connectTimeout > 0 && connectTimeout <= ChronicleOptions.maxConnectTimeout;
        if (!isSupportedTimeout) {
            throw new TypeError(`connectTimeout must be a whole number of milliseconds between 1 and ${ChronicleOptions.maxConnectTimeout}.`);
        }
        return connectTimeout;
    }

    private static validateTelemetry(telemetry?: ChronicleTelemetryOptions): void {
        ChronicleOptions.validateSpanNames(telemetry?.spanNames);
        ChronicleOptions.validateEventSourceIdPolicy(telemetry?.eventSourceId);
    }

    private static validateSpanNames(spanNames?: string): void {
        if (spanNames !== undefined && !ChronicleOptions._spanNames.has(spanNames)) {
            throw new TypeError('telemetry.spanNames must be legacy or convention.');
        }
    }

    private static validateEventSourceIdPolicy(policy: ChronicleTelemetryOptions['eventSourceId']): void {
        if (policy === undefined) return;
        if (!ChronicleOptions._eventSourceIdModes.has(policy?.mode)) {
            throw new TypeError('telemetry.eventSourceId.mode must be raw or hmac.');
        }
        if (policy.mode === 'hmac' && !ChronicleOptions.isNonEmptyKey(policy.key)) {
            throw new TypeError('telemetry.eventSourceId.key must be a non-empty Uint8Array for hmac mode.');
        }
    }

    private static readonly _spanNames: ReadonlySet<unknown> = new Set(['legacy', 'convention']);
    private static readonly _eventSourceIdModes: ReadonlySet<unknown> = new Set(['raw', 'hmac']);

    private static isNonEmptyKey(key: unknown): boolean {
        return types.isUint8Array(key) && key.byteLength > 0;
    }

    /** The default maximum gRPC message size in bytes: 100 MB. */
    static readonly defaultMaxMessageSize = 100 * 1024 * 1024;

    /** The default time, in milliseconds, the client waits for the kernel's compatibility check: 10 seconds. */
    static readonly defaultConnectTimeout = 10_000;

    /** The longest connect timeout, in milliseconds, the client accepts: the largest unsigned 32-bit integer. */
    static readonly maxConnectTimeout = 4_294_967_295;

    private static defaultDiscoveryPatterns(): string[] {
        const typescriptEntry = /\.(?:ts|tsx|mts|cts)$/i.test(process.argv[1] ?? '');
        const typescriptLoader = process.execArgv.some(arg => /(?:tsx|ts-node|--experimental-strip-types|--experimental-transform-types)/i.test(arg));
        // process.features.typescript is set on every Node.js 24+ process (type stripping), so it
        // does not mean the program was started from TypeScript; it is deliberately not consulted.
        const discoversTypeScript = typescriptEntry || !!process.env.VITEST || typescriptLoader;
        if (!discoversTypeScript) return [];
        return [
            '**/*.ts',
            '**/*.tsx',
            '!**/*.d.ts',
            '!**/node_modules',
            '!**/dist',
            '!**/build',
            '!**/.git',
            '!**/.vscode',
            '!**/*.spec.ts',
            '!**/*.test.ts',
            '!**/*.spec.tsx',
            '!**/*.test.tsx'
        ];
    }

    private static shouldSkipKeepAlive(connectionString: ChronicleConnectionString, options?: ChronicleOptionsFactoryParams): boolean {
        return options?.skipKeepAlive === true || connectionString.skipKeepAlive;
    }

    /**
     * Creates a {@link ChronicleOptions} instance from a connection string.
     * @param connectionString - The connection string to parse and use.
     * @returns A new ChronicleOptions instance.
     */
    static fromConnectionString(
        connectionString: string | ChronicleConnectionString,
        options?: ChronicleOptionsFactoryParams
    ): ChronicleOptions {
        const parsed = typeof connectionString === 'string'
            ? new ChronicleConnectionString(connectionString)
            : connectionString;
        const factoryOptions: ChronicleOptionsFactoryParams = options ?? {};
        return new ChronicleOptions({
            namespaceResolver: factoryOptions.namespaceResolver,
            connectionString: parsed,
            authentication: factoryOptions.authentication,
            skipKeepAlive: ChronicleOptions.shouldSkipKeepAlive(parsed, options),
            registrationMode: factoryOptions.registrationMode,
            activationId: factoryOptions.activationId,
            activationScope: factoryOptions.activationScope,
            lifecycleScope: factoryOptions.lifecycleScope,
            defaultCallDeadline: factoryOptions.defaultCallDeadline,
            clientArtifactsProvider: factoryOptions.clientArtifactsProvider,
            discoveryPatterns: factoryOptions.discoveryPatterns,
            defaultSinkTypeId: factoryOptions.defaultSinkTypeId,
            defaultGraphSinkTypeId: factoryOptions.defaultGraphSinkTypeId,
            reactorResultHandler: factoryOptions.reactorResultHandler,
            externalServices: factoryOptions.externalServices,
            readModelReactorActivator: factoryOptions.readModelReactorActivator,
            readModelReactorResultHandler: factoryOptions.readModelReactorResultHandler,
            readModelReactorOnError: factoryOptions.readModelReactorOnError,
            eventEnrichmentProviders: factoryOptions.eventEnrichmentProviders,
            eventTagEnrichers: factoryOptions.eventTagEnrichers,
            audiences: factoryOptions.audiences,
            concurrencyScopeStrategy: factoryOptions.concurrencyScopeStrategy,
            artifactActivator: factoryOptions.artifactActivator,
            readModelNamingPolicy: factoryOptions.readModelNamingPolicy,
            maxReceiveMessageSize: factoryOptions.maxReceiveMessageSize,
            maxSendMessageSize: factoryOptions.maxSendMessageSize,
            connectTimeout: factoryOptions.connectTimeout,
            multiplexObservation: factoryOptions.multiplexObservation,
            telemetry: factoryOptions.telemetry,
            logger: factoryOptions.logger
        });
    }

    /**
     * Configures a short-lived process with keep-alive disabled and client-hosted observers omitted.
     * @param connectionString - The connection string to parse and use.
     * @param options - Other client options, including the registration mode (inline by default).
     * @returns A new ChronicleOptions instance.
     */
    static forShortLivedProcess(
        connectionString: string | ChronicleConnectionString,
        options?: Omit<ChronicleOptionsFactoryParams, 'skipKeepAlive'>
    ): ChronicleOptions {
        const result = ChronicleOptions.fromConnectionString(connectionString, { ...options, skipKeepAlive: true });
        ChronicleOptions._shortLivedProcesses.add(result);
        return result;
    }

    private static readonly _shortLivedProcesses = new WeakSet<ChronicleOptions>();

    /** @internal Whether automatic registration should omit client-hosted observers. */
    static isShortLivedProcess(options: ChronicleOptions): boolean {
        return ChronicleOptions._shortLivedProcesses.has(options);
    }

    /**
     * Creates a {@link ChronicleOptions} instance for local development.
     * Connects to Chronicle on localhost:35000 using the standard development
     * client credentials, matching the default Chronicle development server
     * configuration. The Chronicle server requires TLS on its single port, so
     * this connects over TLS against the server's self-signed development
     * certificate.
     * @returns A new ChronicleOptions instance for development.
     */
    static development(options?: ChronicleOptionsFactoryParams): ChronicleOptions {
        return ChronicleOptions.fromConnectionString(ChronicleConnectionString.Development, options);
    }
}
