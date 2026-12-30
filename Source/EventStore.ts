// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createLogger } from './logging/createLogger.js';
import type { ArtifactRegistrationResult, ProjectionRegistrationOutcome } from './ArtifactRegistrationResult.js';
import { ArtifactRegistrationAttempt } from './artifacts/ArtifactRegistrationAttempt.js';
import type { ChronicleTelemetryOptions } from './telemetry/ChronicleTelemetryOptions.js';
import { setTelemetryAttribute, recordSafeException } from './telemetry/spanAttributes.js';
import { SpanStatusCode } from '@opentelemetry/api';
import { ChronicleConnection } from './connection/index.js';
import { EventSources } from './eventSources/EventSources.js';
import type { IEventSources } from './eventSources/IEventSources.js';
import { ConnectionLifecycle } from './connection/ConnectionLifecycle.js';
import { ensureQuerySuccess } from './connection/callResults.js';
import { EventLog } from './eventSequences/EventLog.js';
import { EventSequence } from './eventSequences/EventSequence.js';
import { EventSequenceId } from './eventSequences/EventSequenceId.js';
import type { EventEnrichmentProvider } from './eventSequences/EventEnrichmentProvider.js';
import { ConcurrencyScopeStrategies } from './eventSequences/ConcurrencyScopeStrategies.js';
import type { ConcurrencyScopeStrategy } from './eventSequences/ConcurrencyScopeStrategy.js';
import { IEventLog } from './eventSequences/IEventLog.js';
import { IEventSequence } from './eventSequences/IEventSequence.js';
import { EventStoreName } from './EventStoreName.js';
import { EventStoreNamespaceName } from './EventStoreNamespaceName.js';
import { IEventStore } from './IEventStore.js';
import { EventTypes } from './events/EventTypes.js';
import { IEventTypes } from './events/IEventTypes.js';
import { Constraints } from './events/constraints/Constraints.js';
import { IConstraints } from './events/constraints/IConstraints.js';
import { eventSequenceIdForProjection, prepareProjectionRegistration, projectionBindingForReadModel, Projections, subscribeForRuntimeProjections } from './projections/Projections.js';
import { IProjections } from './projections/IProjections.js';
import { Graphs } from './projections/graphs/Graphs.js';
import type { IGraphs } from './projections/graphs/IGraphs.js';
import { WellKnownSinks } from './sinks/index.js';
import { Reactors } from './reactors/Reactors.js';
import { getReactorEventTypes } from './reactors/ReactorDispatcher.js';
import { ReducerEventDispatcher } from './reducers/ReducerEventDispatcher.js';
import type { ReactorResultHandler } from './reactors/ReactorResultHandler.js';
import type { ClientArtifactsActivator } from './artifacts/ClientArtifactsActivator.js';
import type { ReadModelNamingPolicy } from './readModels/ReadModelNamingPolicy.js';
import { IReactors } from './reactors/IReactors.js';
import { Reducers } from './reducers/Reducers.js';
import { IReducers } from './reducers/IReducers.js';
import { IReadModels } from './readModels/IReadModels.js';
import { ReadModels } from './readModels/ReadModels.js';
import { DecisionReads } from './readModels/decisionReads/DecisionReads.js';
import type { IDecisionReads } from './readModels/decisionReads/IDecisionReads.js';
import { ReadModelReactors } from './readModels/ReadModelReactors.js';
import type { ReadModelReactorActivator } from './readModels/ReadModelReactorActivator.js';
import type { ReadModelReactorResultHandler } from './readModels/ReadModelReactorResultHandler.js';
import type { ReadModelReactorErrorHandler } from './readModels/ReadModelReactorErrorHandler.js';
import { EventSeeding } from './seeding/EventSeeding.js';
import { IEventSeeding } from './seeding/IEventSeeding.js';
import { observeOperation } from './telemetry/observeOperation.js';
import type { Guid } from '@cratis/fundamentals';
import { NamespaceBindings } from './namespaces/NamespaceBindings.js';
import type { NamespaceBinding } from './namespaces/NamespaceBinding.js';
import { DefaultClientArtifactsProvider } from './artifacts/DefaultClientArtifactsProvider.js';
import type { IClientArtifactsProvider } from './artifacts/IClientArtifactsProvider.js';
import { validateArtifactSchemas } from './artifacts/validateArtifactSchemas.js';
import { refuseClientHostedObservers } from './artifacts/refuseClientHostedObservers.js';
import type { EventTagEnricher } from './events/EventTagEnricher.js';
import { createEventTagResolver, type ResolveEventTags } from './events/resolveEventTags.js';
import { IUnitOfWorkManager } from './transactions/IUnitOfWorkManager.js';
import { UnitOfWorkManager } from './transactions/UnitOfWorkManager.js';
import { IJobs } from './jobs/IJobs.js';
import { Jobs } from './jobs/Jobs.js';
import type { IOccurrences } from './occurrences/IOccurrences.js';
import { Occurrences } from './occurrences/Occurrences.js';
import { Patterns, type IPatterns } from './patterns/index.js';
import { IWebhooks } from './webhooks/IWebhooks.js';
import { Webhooks } from './webhooks/Webhooks.js';
import { EventStoreSubscriptions } from './eventStoreSubscriptions/EventStoreSubscriptions.js';
import { IEventStoreSubscriptions } from './eventStoreSubscriptions/IEventStoreSubscriptions.js';
import { resolveImplicitSubscriptions, resolveProjectionSubscriptions } from './eventStoreSubscriptions/resolveImplicitSubscriptions.js';
import { ImplicitSubscriptions } from './eventStoreSubscriptions/ImplicitSubscriptions.js';
import { ExternalServices } from './externalServices/ExternalServices.js';
import { Captures } from './captures/Captures.js';
import type { ICaptures } from './captures/ICaptures.js';
import { Secrets } from './secrets/Secrets.js';
import type { ISecrets } from './secrets/ISecrets.js';
import { IExternalServices } from './externalServices/IExternalServices.js';
import { IdentityManager } from './identities/IdentityManager.js';
import { IIdentityManager } from './identities/IIdentityManager.js';
import { PIIManager } from './compliance/PIIManager.js';
import { IPIIManager } from './compliance/IPIIManager.js';
import { FailedPartitions } from './observation/FailedPartitions.js';
import { IFailedPartitions } from './observation/IFailedPartitions.js';
import { IObservers } from './observation/IObservers.js';
import { Observers } from './observation/Observers.js';
import { Branches } from './branches/Branches.js';
import { BranchesNotSupported } from './branches/BranchesNotSupported.js';
import type { BranchName } from './branches/BranchName.js';
import { isBranchNamespace } from './branches/branchNamespaces.js';
import type { IBranches } from './branches/IBranches.js';
import { runsIn } from './branches/runsInBranch.js';
import type { ScopeOpener } from './branches/ScopeOpener.js';

import { RegistrationMode } from './RegistrationMode.js';
import { RegistrationArtifactKind as Artifact } from './RegistrationArtifactKind.js';
import { EventStoreStartupState } from './EventStoreStartupState.js';
import type { EventStoreStartupTracker } from './EventStoreStartupTracker.js';
import { startupArtifacts } from './StartupRegistration.js';

type RegistrationStage = (kinds: Artifact | Artifact[], work: () => Promise<void>) => Promise<void>;

/**
 * Implements {@link IEventStore} by communicating with the Chronicle Kernel
 * via gRPC using the provided {@link ChronicleConnection}.
 */
export class EventStore implements IEventStore {
    private readonly _logger: ReturnType<typeof createLogger>;

    readonly eventLog: IEventLog;
    readonly eventTypes: IEventTypes;
    readonly eventSources: IEventSources;
    readonly constraints: IConstraints;
    readonly projections: IProjections;
    readonly graphs: IGraphs;
    readonly reactors: IReactors;
    readonly reducers: IReducers;
    readonly readModels: IReadModels;
    readonly decisionReads: IDecisionReads;
    readonly readModelReactors: ReadModelReactors;
    readonly unitOfWorkManager: IUnitOfWorkManager;
    readonly jobs: IJobs;
    readonly occurrences: IOccurrences;
    readonly patterns: IPatterns;
    readonly webhooks: IWebhooks;
    readonly subscriptions: IEventStoreSubscriptions;
    readonly seeding: IEventSeeding;
    readonly externalServices: IExternalServices;

    /** @inheritdoc */
    readonly captures: ICaptures;

    /** @inheritdoc */
    readonly secrets: ISecrets;
    readonly identities: IIdentityManager;
    readonly pii: IPIIManager;
    readonly failedPartitions: IFailedPartitions;
    readonly observers: IObservers;
    readonly branches: IBranches;

    private _scopeOpener?: ScopeOpener;
    private readonly _sequences: Map<string, IEventSequence> = new Map();
    private readonly _constraints: Constraints;
    private readonly _projections: Projections;
    private readonly _resolveEventTags: ResolveEventTags;
    private _implicitSubscriptions: ImplicitSubscriptions;
    private _registrationAttempt = new ArtifactRegistrationAttempt();
    private _registrationMode = RegistrationMode.Inline;
    private _startup?: EventStoreStartupTracker;
    private _isShortLivedProcess = false;
    private readonly _graphs: Graphs;
    private readonly _decisionReads: DecisionReads;
    private readonly _occurrences: Occurrences;

    /** Gets a snapshot of the latest registration attempt, not observer readiness. */
    get registrationResult(): ArtifactRegistrationResult {
        return this._registrationAttempt.result;
    }

    constructor(
        readonly name: EventStoreName,
        readonly namespace: EventStoreNamespaceName,
        private readonly _connection: ChronicleConnection,
        lifecycle: ConnectionLifecycle,
        defaultSinkTypeId: string,
        private readonly _artifacts: IClientArtifactsProvider = DefaultClientArtifactsProvider.default,
        reactorResultHandler?: ReactorResultHandler,
        artifactActivator?: ClientArtifactsActivator,
        readModelNamingPolicy?: ReadModelNamingPolicy,
        private readonly _telemetry?: ChronicleTelemetryOptions,
        private readonly _skipKeepAlive: boolean = false,
        defaultGraphSinkTypeId: string = WellKnownSinks.Neo4j,
        private readonly _eventEnrichmentProviders: readonly EventEnrichmentProvider[] = [],
        private readonly _concurrencyScopeStrategy: ConcurrencyScopeStrategy = ConcurrencyScopeStrategies.optimistic,
        readModelReactorActivator?: ReadModelReactorActivator,
        readModelReactorResultHandler?: ReadModelReactorResultHandler,
        readModelReactorOnError?: ReadModelReactorErrorHandler,
        eventTagEnrichers: readonly EventTagEnricher[] = []
    ) {
        this._logger = createLogger('@cratis/chronicle/EventStore', _connection.logger);
        this._resolveEventTags = createEventTagResolver(name.value, eventTagEnrichers);
        this.unitOfWorkManager = new UnitOfWorkManager(this, {
            concurrencyScopeStrategy: _concurrencyScopeStrategy,
            resolveEventTags: this._resolveEventTags,
            hasKernelCapability: capability => _connection.hasKernelCapability(capability)
        });

        const artifacts = this._artifacts;
        this._constraints = new Constraints(name.value, _connection, artifacts);
        this.constraints = this._constraints;
        this.eventSources = new EventSources(name.value, _connection, artifacts);
        const resolveConstraintMessage = this._constraints.resolveMessageFor.bind(this._constraints);
        this.eventLog = new EventLog(name.value, namespace.value, _connection, this.unitOfWorkManager, resolveConstraintMessage, _telemetry, this.eventSources, _eventEnrichmentProviders, _concurrencyScopeStrategy, this._resolveEventTags);
        this._sequences.set(EventSequenceId.eventLog.value, this.eventLog);

        this.eventTypes = new EventTypes(name.value, _connection, artifacts);
        this._projections = new Projections(name.value, namespace.value, _connection, artifacts, defaultSinkTypeId, readModelNamingPolicy);
        this.projections = this._projections;
        this.graphs = this._graphs = new Graphs(name.value, _connection, artifacts, defaultGraphSinkTypeId);
        this.reactors = new Reactors(artifacts, _connection, name.value, namespace.value, lifecycle, this.eventLog, reactorResultHandler, this, artifactActivator, _skipKeepAlive);
        this.reducers = new Reducers(artifacts, _connection, name.value, namespace.value, lifecycle, defaultSinkTypeId, this, artifactActivator, readModelNamingPolicy, _skipKeepAlive);
        this.readModels = new ReadModels(name.value, namespace.value, _connection, artifacts, defaultSinkTypeId, readModelType => this.projections.hasForModel(readModelType), readModelNamingPolicy, lifecycle,
            (projectionId, type, modelBound) => this._projections[eventSequenceIdForProjection](projectionId, type, modelBound),
            readModelType => this._projections[projectionBindingForReadModel](readModelType));
        this.decisionReads = this._decisionReads = new DecisionReads(name.value, namespace.value, _connection, artifacts, this._projections, this.unitOfWorkManager);
        this.readModelReactors = new ReadModelReactors(artifacts, this,
            targetNamespace => targetNamespace === namespace.value ? this.eventLog : new EventLog(name.value, targetNamespace, _connection,
                this.unitOfWorkManager, resolveConstraintMessage, _telemetry, this.eventSources, _eventEnrichmentProviders, _concurrencyScopeStrategy, this._resolveEventTags),
            readModelReactorActivator, readModelReactorResultHandler, readModelReactorOnError, _connection.logger);
        this.jobs = new Jobs(name.value, namespace.value, _connection);
        this.occurrences = this._occurrences = new Occurrences(name.value, namespace.value, _connection, _artifacts, {
            lifecycle,
            logger: _connection.logger,
            activator: artifactActivator,
            enabled: () => !this._isShortLivedProcess,
            store: () => ({ eventStore: this, readModels: this.readModels })
        });
        this.patterns = new Patterns(name.value, namespace.value, _connection);
        this.webhooks = new Webhooks(name.value, _connection, this.eventTypes, artifacts);
        this.subscriptions = new EventStoreSubscriptions(this.eventTypes, name.value, _connection);
        this._implicitSubscriptions = new ImplicitSubscriptions(this.subscriptions);
        this._projections[subscribeForRuntimeProjections] = (definitions, register) => this._implicitSubscriptions.registerWith(
            `runtime:${namespace.value}/${definitions.map(definition => definition.Identifier).join(',')}`, resolveProjectionSubscriptions(definitions), register);
        this.seeding = new EventSeeding(name.value, _connection, artifacts, this.eventSources);
        this.externalServices = new ExternalServices(name.value, _connection);
        this.captures = new Captures(name.value, namespace.value, _connection, artifacts);
        this.secrets = new Secrets(name.value, namespace.value, _connection);
        this.identities = new IdentityManager(name.value, namespace.value, _connection);
        this.pii = new PIIManager(name.value, namespace.value, _connection);
        this.failedPartitions = new FailedPartitions(name.value, namespace.value, _connection);
        this.observers = new Observers(name.value, namespace.value, _connection);
        this.branches = new Branches(name.value, namespace.value, _connection, (scopedNamespace, branch) => this.openScope(scopedNamespace, branch));

        // A branch is for trying things out without effects: no reactor runs in it unless it opts in for the branch name.
        if (isBranchNamespace(namespace.value)) {
            (this.reactors as Reactors).admits = () => false;
        }
    }

    /**
     * Shares the implicit source store subscriptions with the other namespaces of the same store, since the kernel keeps
     * one subscription per target store. The Chronicle client sets this when it creates the event store.
     * @param subscriptions - The {@link ImplicitSubscriptions} for this store.
     */
    useImplicitSubscriptions(subscriptions: ImplicitSubscriptions): void {
        this._implicitSubscriptions = subscriptions;
    }

    /**
     * Lets the event store open the event stores of its rehearsals and branches. The Chronicle client sets this when it
     * creates the event store.
     * @param opener - The {@link ScopeOpener}.
     */
    useScopeOpener(opener: ScopeOpener): void {
        this._scopeOpener = opener;
    }

    /**
     * Lets the reactors that opted in for a branch name run in this event store, which is a branch with that name.
     * Must be called before the artifacts are registered.
     * @param branch - The {@link BranchName} of the branch.
     */
    runInBranch(branch: BranchName): void {
        (this.reactors as Reactors).admits = type => runsIn(type, branch);
    }

    private openScope(scopedNamespace: string, branch?: BranchName): Promise<IEventStore> {
        if (!this._scopeOpener) return Promise.reject(new BranchesNotSupported(this.name.value));
        return this._scopeOpener(scopedNamespace, branch);
    }

    /** @internal Configures client-managed startup before the handle is published. */
    configureStartup(mode: RegistrationMode, startup: EventStoreStartupTracker, shortLived: boolean): void {
        this._registrationMode = mode;
        this._startup = startup;
        this._isShortLivedProcess = shortLived;
        const observe = () => startup.projectionObserver();
        this._projections.observeProjectionCalls = observe;
        this._graphs.observeProjectionCalls = observe;
        this._decisionReads.observeProjectionCalls = observe;
    }

    /**
     * Registers all discovered artifacts with the Chronicle Kernel.
     * Called on initial connect and on reconnect.
     * @param reason - Why this registration attempt started.
     * @returns A promise that resolves when all registrations are complete.
     */
    async registerArtifacts(reason = 'explicit'): Promise<void> {
        const attempt = new ArtifactRegistrationAttempt(this._registrationAttempt.attemptId + 1, reason);
        this._registrationAttempt = attempt;
        const pending = this._startup?.start(startupArtifacts(this._registrationMode, !this._skipKeepAlive));
        const stage = async (kinds: Artifact | Artifact[], work: () => Promise<void>) => {
            await work();
            for (const kind of Array.isArray(kinds) ? kinds : [kinds]) pending?.delete(kind);
        };
        try {
            await this.performRegistration(attempt, stage);
            attempt.complete();
            this._startup?.finish(EventStoreStartupState.Completed, pending);
        } catch (error) {
            attempt.fail(error);
            this._startup?.finish(EventStoreStartupState.Failed, pending);
            throw error;
        }
    }

    private async performRegistration(attempt: ArtifactRegistrationAttempt, stage: RegistrationStage): Promise<void> {
        if (this._registrationMode !== RegistrationMode.Inline) {
            // Reads and appends still need local metadata in modes that limit kernel registration.
            await this.eventTypes.discover();
            await this.eventSources.discover();
            await this.projections.discover();
            if (this._registrationMode === RegistrationMode.EventTypesOnly) {
                await stage(Artifact.EventType, () => this.eventTypes.register());
            }
            if (!this._skipKeepAlive) await (this.reactors as Reactors).restoreExplicitRegistrations();
            return;
        }

        await this.discoverInlineArtifacts();
        await this._occurrences.requireDelivery();
        const recordProjection = (outcome: ProjectionRegistrationOutcome) => attempt.record(outcome);
        const projectionDefinitions = await this._projections[prepareProjectionRegistration](recordProjection);
        const subscriptionArtifacts = this._isShortLivedProcess ? {
            eventTypes: this._artifacts.eventTypes, reactors: [], reducers: []
        } : this._artifacts;
        const implicitSubscriptions = resolveImplicitSubscriptions(subscriptionArtifacts, this.name.value, projectionDefinitions);

        this._logger.debug('Registering discovered artifacts', {
            eventStore: this.name.value,
            namespace: this.namespace.value
        });

        await stage(Artifact.EventType, () => this.eventTypes.register());
        await stage(Artifact.Trigger, () => this._occurrences.register());
        await stage(Artifact.EventSource, () => this.eventSources.register());
        await stage(Artifact.ExternalSubscription, () => this._implicitSubscriptions.replace(`pass:${this.namespace.value}`, implicitSubscriptions));
        await Promise.all([
            stage(Artifact.Constraint, () => this.constraints.register()),
            stage([Artifact.ReadModel, Artifact.Projection], () => this._projections.register(recordProjection)),
            stage(Artifact.Graph, () => this.graphs.register()),
            ...(!this._isShortLivedProcess ? [
                stage(Artifact.Reactor, () => this.reactors.register()),
                stage(Artifact.Reducer, () => this.reducers.register())
            ] : []),
            stage(Artifact.Webhook, () => this.webhooks.registerDiscovered())
        ]);

        // A capture appends events the moment it starts, so like seeding it goes behind every observer that should see them.
        await stage(Artifact.Capture, () => this.captures.registerDiscovered());
        await stage(Artifact.SeedData, () => this.seeding.register());
        if (!this._isShortLivedProcess) await stage(Artifact.ReadModelReactor, () => this.readModelReactors.start());
        await this._occurrences.startActivation();
        await this._occurrences.startDelivery();

        this._logger.info('Artifact registration completed', {
            eventStore: this.name.value,
            namespace: this.namespace.value
        });
    }

    /** @internal Shares lifecycle activation with the other namespace handles of this store. */
    configureOccurrenceLifecycle(...configuration: Parameters<Occurrences['configureLifecycle']>): void {
        this._occurrences.configureLifecycle(...configuration);
    }

    private async discoverInlineArtifacts(): Promise<void> {
        const rejectHostedObservers = this._skipKeepAlive && !this._isShortLivedProcess;
        if (rejectHostedObservers) refuseClientHostedObservers(this._artifacts);

        this._logger.debug('Discovering artifacts for registration', {
            eventStore: this.name.value,
            namespace: this.namespace.value
        });

        this._occurrences.discover();
        await this.eventTypes.discover();
        await this.eventSources.discover();
        await Promise.all([
            this.constraints.discover(),
            this.projections.discover(),
            this.graphs.discover(),
            ...(!this._isShortLivedProcess ? [this.reactors.discover(), this.reducers.discover()] : []),
            this.webhooks.discover(),
            this.seeding.discover()
        ]);

        if (rejectHostedObservers) refuseClientHostedObservers(this._artifacts);
        validateArtifactSchemas(this._artifacts);
        if (this._isShortLivedProcess) return;
        for (const type of this._artifacts.reactors) {
            getReactorEventTypes(type, this._artifacts.eventTypes);
        }
        for (const type of this._artifacts.reducers) {
            new ReducerEventDispatcher(type, this._artifacts.eventTypes);
        }
    }

    /** @internal Stops ordinary occurrence delivery when this handle is evicted. */
    stopOccurrenceDelivery(): void {
        this._occurrences.stopDelivery();
    }

    /** Stops the store's long-lived observations when the client is disposed. */
    disposeObservations(): void {
        (this.reactors as Reactors).dispose();
        (this.reducers as Reducers).dispose();
        this._occurrences.dispose();
        this.readModelReactors.stop();
        (this.readModels as ReadModels).dispose();
    }

    /** @inheritdoc */
    getEventSequence(id: EventSequenceId): IEventSequence {
        const existing = this._sequences.get(id.value);
        if (existing) {
            return existing;
        }

        const sequence = new EventSequence(
            id, this.name.value, this.namespace.value, this._connection, this.unitOfWorkManager,
            this._constraints.resolveMessageFor.bind(this._constraints), this._telemetry, this.eventSources, this._eventEnrichmentProviders, this._concurrencyScopeStrategy, this._resolveEventTags
        );
        this._sequences.set(id.value, sequence);
        return sequence;
    }

    /** @inheritdoc */
    async getNamespaces(): Promise<EventStoreNamespaceName[]> {
        return observeOperation('getNamespaces', async span => {
            setTelemetryAttribute(span, 'eventStore', this.name.value);
            try {
                const response = await this._connection.namespaces.allNamespaces({ EventStore: this.name.value });
                const result = ensureQuerySuccess('get namespaces', response).map(namespace => new EventStoreNamespaceName(namespace.Name));
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    /** @inheritdoc */
    lookupNamespaceBinding(namespace: string | EventStoreNamespaceName): Promise<NamespaceBinding> {
        return new NamespaceBindings(this.name, this._connection.namespaces).lookup(namespace);
    }

    /** @inheritdoc */
    removeNamespace(namespace: string | EventStoreNamespaceName, incarnation?: string | Guid): Promise<void> {
        return new NamespaceBindings(this.name, this._connection.namespaces).remove(namespace, incarnation);
    }
}
