// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ProjectionCallObserver } from '../EventStoreStartupTracker.js';
import { createLogger } from '../logging/createLogger.js';
import type { ProjectionDefinition } from '@cratis/chronicle.contracts';
import { Constructor, Guid } from '@cratis/fundamentals';
import { IClientArtifactsProvider } from '../artifacts/index.js';
import { ChronicleConnection } from '../connection/index.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../eventSequences/EventSequenceNumber.js';
import { JobId } from '../jobs/JobId.js';
import { FailedPartition } from '../observation/FailedPartition.js';
import { FailedPartitions } from '../observation/FailedPartitions.js';
import type { FastForwardResult } from '../observation/FastForwardResult.js';
import { toFastForwardResult } from '../observation/toFastForwardResult.js';
import { toObserverRunningState } from '../observation/toObserverRunningState.js';
import type { ReadModelNamingPolicy } from '../readModels/ReadModelNamingPolicy.js';
import type { ProjectionReadModelBinding } from '../readModels/ReadModels.js';
import { getReadModelId } from '../readModels/readModel.js';
import { assertUniqueReadModelIds } from '../readModels/assertUniqueReadModelIds.js';
import { rootReadModelTypes } from '../readModels/rootReadModelTypes.js';
import { IProjections } from './IProjections.js';
import { getProjectionMetadata } from './declarative/projection.js';
import { getEventSequenceMetadata } from './modelBound/eventSequence.js';
import { isModelBoundProjection } from './modelBound/isModelBoundProjection.js';
import { ProjectionId } from './ProjectionId.js';
import { ProjectionQueryResult } from './ProjectionQueryResult.js';
import { ProjectionState } from './ProjectionState.js';
import { ProjectionDefinitionCompiler } from './ProjectionDefinitionCompiler.js';
import { ensureChildrenOrderingIsSupported } from './childrenOrderingSupport.js';
import { registerProjectionWithRetry } from './registerProjectionWithRetry.js';
import type { ProjectionRegistrationOutcome } from '../ArtifactRegistrationResult.js';
import type { ResolvedModelBoundMetadata } from './ResolvedModelBoundMetadata.js';
import { UnableToQueryProjection } from './UnableToQueryProjection.js';
import type { IProjectionBuilderFor } from './declarative/IProjectionBuilderFor.js';
import type { CompiledProjectionDefinitions } from './CompiledProjectionDefinitions.js';
import { RuntimeProjectionDefinitions } from './RuntimeProjectionDefinitions.js';
import type { ProjectionCaughtUpResult } from './ProjectionCaughtUpResult.js';
import type { WaitTillCaughtUpOptions } from './WaitTillCaughtUpOptions.js';
import { waitForProjectionsCaughtUp } from './waitForProjectionsCaughtUp.js';

type RecordProjectionOutcome = (outcome: ProjectionRegistrationOutcome) => void;

/** Definitions one registration attempt sends, and the discovered ones it retains for decision reads. */
type PreparedProjectionRegistration = {
    readonly discovered: ProjectionDefinition[];
    readonly registration: CompiledProjectionDefinitions;
};

/** Internal registration step shared with the event store's subscription pass. */
export const prepareProjectionRegistration = Symbol('prepareProjectionRegistration');

/** Internal hook the event store sets to subscribe to source stores around registering a runtime projection on an inbox. */
export const subscribeForRuntimeProjections = Symbol('subscribeForRuntimeProjections');

/** Internal hook the read models use to query the event sequence a discovered projection observes. */
export const eventSequenceIdForProjection = Symbol('eventSequenceIdForProjection');

/** Internal hook the read models use to find the accepted projection of a read model that artifact metadata does not name. */
export const projectionBindingForReadModel = Symbol('projectionBindingForReadModel');

/**
 * Implements {@link IProjections}, managing discovery and registration of projections
 * with the Chronicle Kernel.
 */
export class Projections implements IProjections {
    private readonly _declarative = new Map<string, Constructor>();
    private readonly _modelBound = new Map<string, Constructor>();
    private readonly _failedPartitions: FailedPartitions;
    private readonly _runtime = new RuntimeProjectionDefinitions();
    private readonly _prepared = new WeakMap<RecordProjectionOutcome, PreparedProjectionRegistration>();
    /** Each definition as the kernel last accepted it, recorded per projection so a partly failed pass keeps what succeeded. */
    private readonly _accepted = new Map<string, ProjectionDefinition>();
    private _compiledDefinitions: ProjectionDefinition[] = [];
    private _registrationVersion = 0;

    /** Subscribes to the source stores a runtime projection reads from through an inbox, then calls register. */
    [subscribeForRuntimeProjections]?: (definitions: readonly ProjectionDefinition[], register: () => Promise<void>) => Promise<void>;

    private readonly _logger: ReturnType<typeof createLogger>;

    /**
     * Creates a new {@link Projections} instance.
     * @param _eventStore - The event store name.
     * @param _namespace - The event store namespace.
     * @param _connection - Chronicle connection.
     * @param _clientArtifacts - Provider for discovered client artifact types.
     * @param _defaultSinkTypeId - The identifier of the default read model sink.
     * @param _readModelNamingPolicy - Optional policy naming the container of each read model.
     */
    /** @internal Tracks the projection interactions of a client-owned event store. */
    observeProjectionCalls?: () => ProjectionCallObserver;

    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: ChronicleConnection,
        private readonly _clientArtifacts: IClientArtifactsProvider,
        private readonly _defaultSinkTypeId: string,
        private readonly _readModelNamingPolicy?: ReadModelNamingPolicy
    ) {
        this._logger = createLogger('@cratis/chronicle/projections', _connection.logger);
        this._failedPartitions = new FailedPartitions(_eventStore, _namespace, _connection);
    }

    /** @internal Gets the version of the retained projection definitions. */
    get registrationVersion(): number {
        return this._registrationVersion;
    }

    /** @internal Gets the registered client definitions for the given read model identifier. */
    getDefinitionsForReadModel(identifier: string): ProjectionDefinition[] {
        return [...this._compiledDefinitions, ...this._runtime.registrations.flatMap(entry => entry.definitions)]
            .filter(definition => definition.ReadModel === identifier);
    }

    /** @inheritdoc */
    async discover(): Promise<void> {
        this._declarative.clear();
        this._modelBound.clear();
        // Sequences stay as last accepted by the kernel, so reads keep agreeing with it when discovery runs again.

        const declarativeTypes = this._clientArtifacts.projections;
        const readModelTypes = rootReadModelTypes(this._clientArtifacts);
        this._logger.debug('Discovering projections', { declarativeCount: declarativeTypes.length, readModelCount: readModelTypes.length });

        for (const type of declarativeTypes) {
            const metadata = getProjectionMetadata(type);
            if (metadata) {
                this._logger.debug('Discovered declarative projection', { projectionId: metadata.id.value, type: type.name });
                this._runtime.assertAvailable(metadata.id.value);
                this._declarative.set(metadata.id.value, type);
            }
        }

        for (const type of readModelTypes) {
            if (!isModelBoundProjection(type)) {
                continue;
            }

            const metadata = this.resolveModelBoundMetadata(type);
            if (!metadata) {
                this._logger.debug('Read model has @fromEvent but no model-bound metadata resolved', { type: type.name });
                continue;
            }

            if (this._runtime.findForModel(type) === metadata.id.value) {
                continue;
            }
            this._runtime.assertAvailable(metadata.id.value);
            this._logger.debug('Discovered model-bound projection', { projectionId: metadata.id.value, type: type.name });
            if (!this._modelBound.has(metadata.id.value)) {
                this._modelBound.set(metadata.id.value, type);
            }
        }

        this._logger.debug('Projection discovery complete', { declarativeCount: this._declarative.size, modelBoundCount: this._modelBound.size });
    }

    /** @inheritdoc */
    async register(record: RecordProjectionOutcome = () => {}): Promise<void> {
        const prepared = this._prepared.get(record) ?? await this.compileRegistration();
        this._prepared.delete(record);
        await this.registerDefinitions(prepared.registration, record);
        this._compiledDefinitions = prepared.discovered;
        this._registrationVersion++;
    }

    /** Gives the subscription pass the same definitions that the registration attempt will send. */
    async [prepareProjectionRegistration](record: RecordProjectionOutcome): Promise<readonly ProjectionDefinition[]> {
        const prepared = await this.compileRegistration();
        // Concurrent attempts have their own outcome recorders and must not consume one another's definitions.
        this._prepared.set(record, prepared);
        return prepared.registration.definitions;
    }

    private async compileRegistration(): Promise<PreparedProjectionRegistration> {
        if (this._declarative.size === 0 && this._modelBound.size === 0) {
            await this.discover();
        }

        this._logger.info('Registering projections', { declarativeCount: this._declarative.size, modelBoundCount: this._modelBound.size });

        const inferred = this._clientArtifacts.projections
            .map(type => getProjectionMetadata(type)?.readModelType)
            .filter((type): type is Constructor => type !== undefined);
        assertUniqueReadModelIds([...rootReadModelTypes(this._clientArtifacts), ...inferred]);
        const compiled = this.compiler().compile(this._declarative.values(), this._modelBound.values());
        const retained = this._runtime.registrations;
        return {
            discovered: compiled.definitions,
            registration: {
                ...compiled,
                definitions: [...compiled.definitions, ...retained.flatMap(entry => entry.definitions)],
                readModels: [...compiled.readModels, ...retained.flatMap(entry => entry.readModels)]
            }
        };
    }

    /** @inheritdoc */
    registerFor<TReadModel>(readModelType: Constructor<TReadModel>, define: (builder: IProjectionBuilderFor<TReadModel>) => void,
        id?: ProjectionId | string): Promise<void> {
        return this.registerRuntime(readModelType, define, id);
    }

    /** @inheritdoc */
    registerModelBound(readModelType: Constructor): Promise<void> {
        return this.registerRuntime(readModelType);
    }

    private async registerRuntime<TReadModel>(readModelType: Constructor<TReadModel>, define?: (builder: IProjectionBuilderFor<TReadModel>) => void,
        id?: ProjectionId | string): Promise<void> {
        await this.discover();
        const identifier = id === undefined ? getReadModelId(readModelType) : this.toProjectionIdValue(id);
        if (!define && this._runtime.hasModelBoundFor(readModelType, identifier)) {
            return;
        }
        const discoveredModelBound = !define && !this._declarative.has(identifier) && this._modelBound.get(identifier) === readModelType;
        this.assertRuntimeRegistrationAvailable(readModelType, identifier, discoveredModelBound);
        const inferred = this._clientArtifacts.projections
            .map(type => getProjectionMetadata(type)?.readModelType)
            .filter((type): type is Constructor => type !== undefined);
        assertUniqueReadModelIds([...rootReadModelTypes(this._clientArtifacts), ...inferred, ...this._runtime.readModelTypes, readModelType]);
        const compiled = this.compiler().compileFor(readModelType, define, identifier);
        await this._runtime.register(readModelType, compiled, define ? 'fluent' : 'modelBound', definition => {
            // The inbox only receives what the store subscribes to; without this the projection sees no events until the next registration.
            const register = () => this.registerDefinitions(definition);
            const subscribe = this[subscribeForRuntimeProjections];
            return subscribe ? subscribe(definition.definitions, register) : register();
        });
        if (discoveredModelBound) {
            this._modelBound.delete(identifier);
            this._compiledDefinitions = this._compiledDefinitions.filter(definition => definition.Identifier !== identifier);
        }
        this._registrationVersion++;
    }

    private assertRuntimeRegistrationAvailable(readModelType: Constructor, identifier: string, discoveredModelBound: boolean): void {
        const discovered = this._declarative.has(identifier) || this._modelBound.has(identifier);
        if (!discoveredModelBound && discovered) {
            throw new Error(`Projection id '${identifier}' is already discovered.`);
        }
        this._runtime.assertAvailable(identifier);
        if (!discoveredModelBound && this.hasForModel(readModelType)) {
            throw new Error(`Read model '${readModelType.name}' already has a projection.`);
        }
    }

    private async registerDefinitions(compiled: CompiledProjectionDefinitions,
        record: (outcome: ProjectionRegistrationOutcome) => void = () => {}): Promise<void> {
        const projections = compiled.definitions;
        for (const projection of projections) {
            ensureChildrenOrderingIsSupported(projection);
        }

        if (projections.length === 0) {
            this._logger.info('No projections to register');
            return;
        }

        projections.forEach(projection => {
            record({ identifier: String(projection.Identifier ?? '<unknown>'), state: 'not-run' });
        });

        const readModels = compiled.readModels;
        if (readModels.length > 0) {
            await this._connection.readModels.registerMany({
                EventStore: this._eventStore,
                Owner: 1,
                ReadModels: readModels,
                Source: 1
            });
        }

        for (const projection of projections) {
            const identifier = String(projection.Identifier ?? '<unknown>');
            if (projection.RemovedWithJoin.length > 0) {
                this._logger.warn(
                    'Root removal via join is not supported by Chronicle and will not remove any read model. ' +
                    'Use removedWith for root removal, or removedWithJoin inside a children collection.',
                    {
                        projectionId: identifier,
                        eventTypeIds: projection.RemovedWithJoin.flatMap(({ Key }) => Key ? [Key.Id] : [])
                    }
                );
            }
            await this.registerWithRetry(projection, identifier, record);
            // Only what the kernel accepted: reads and state queries must use the sequence it observes.
            this._accepted.set(identifier, projection);
        }
    }

    /** @inheritdoc */
    hasFor(projectionId: ProjectionId | string): boolean {
        const id = this.toProjectionIdValue(projectionId);
        return this._declarative.has(id) || this._modelBound.has(id) || this._runtime.has(id);
    }

    /** @inheritdoc */
    hasForModel(readModelType: Constructor): boolean {
        try {
            this.resolveProjectionIdForModel(readModelType);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Gets the event sequence a discovered projection observes: as registered, or as its definition compiles,
     * so an inferred inbox is honored before the projection has been registered.
     * @param projectionId - The projection identifier.
     * @param type - The declarative projection type, or the read model type of a model-bound projection.
     * @param modelBound - Whether the projection is model-bound.
     * @returns The event sequence identifier.
     */
    [eventSequenceIdForProjection](projectionId: string, type: Constructor, modelBound: boolean): string {
        return this.resolveEventSequenceIdFor(projectionId, modelBound ? { modelBound: type } : { declarative: type });
    }

    /**
     * Finds the projection the kernel accepted for a read model: a runtime registration for its type, or a single
     * discovered projection whose read model was inferred to it.
     * @param readModelType - The read model type.
     * @returns The binding, or undefined when no accepted projection maintains the read model.
     */
    [projectionBindingForReadModel](readModelType: Constructor): ProjectionReadModelBinding | undefined {
        const runtimeId = this._runtime.findForModel(readModelType);
        const definition = runtimeId !== undefined
            ? this._runtime.definitionFor(runtimeId)
            : this.singleAcceptedDiscoveredDefinitionFor(getReadModelId(readModelType));
        if (!definition) return undefined;
        return {
            projectionId: String(definition.Identifier),
            readModelIdentifier: String(definition.ReadModel),
            eventSequenceId: definition.EventSequenceId,
            isActive: definition.IsActive !== false,
            isRuntime: runtimeId !== undefined
        };
    }

    private singleAcceptedDiscoveredDefinitionFor(readModelIdentifier: string): ProjectionDefinition | undefined {
        const accepted = Array.from(this._accepted.values()).filter(definition =>
            definition.ReadModel === readModelIdentifier && !this._runtime.has(String(definition.Identifier)));
        return accepted.length === 1 ? accepted[0] : undefined;
    }

    /** @inheritdoc */
    getProjectionIdFor(readModelType: Constructor): ProjectionId {
        return this.resolveProjectionIdForModel(readModelType);
    }

    /** @inheritdoc */
    async getStateFor(projectionId: ProjectionId | string): Promise<ProjectionState> {
        const id = this.toProjectionIdValue(projectionId);
        const eventSequenceId = this.resolveEventSequenceIdFor(id);

        const response = await this._connection.observers.getObserverInformation({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            ObserverId: id,
            EventSequenceId: eventSequenceId
        });

        return {
            runningState: toObserverRunningState(response.RunningState),
            isSubscribed: response.IsSubscribed,
            nextEventSequenceNumber: new EventSequenceNumber(response.NextEventSequenceNumber),
            lastHandledEventSequenceNumber: new EventSequenceNumber(response.LastHandledEventSequenceNumber),
            tailEventSequenceNumber: new EventSequenceNumber(response.TailEventSequenceNumber)
        };
    }

    /** @inheritdoc */
    getStateForModel(readModelType: Constructor): Promise<ProjectionState> {
        return this.getStateFor(this.resolveProjectionIdForModel(readModelType));
    }

    /** @inheritdoc */
    getFailedPartitionsForModel(readModelType: Constructor): Promise<FailedPartition[]> {
        const projectionId = this.resolveProjectionIdForModel(readModelType);
        return this._failedPartitions.getFailedPartitionsFor(projectionId.value);
    }

    /** @inheritdoc */
    async replay(projectionId: ProjectionId | string): Promise<JobId> {
        const id = this.toProjectionIdValue(projectionId);

        const response = await this._connection.observers.replay({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            ObserverId: id,

            // The kernel resolves the observer's own event sequence from its identifier - it does not
            // need to be told which one to replay.
            EventSequenceId: ''
        });

        return response.JobId ? JobId.from(response.JobId) : JobId.from(Guid.empty);
    }

    /** @inheritdoc */
    replayForModel(readModelType: Constructor): Promise<JobId> {
        return this.replay(this.resolveProjectionIdForModel(readModelType));
    }

    /** @inheritdoc */
    async fastForward(projectionId: ProjectionId | string): Promise<FastForwardResult> {
        const response = await this._connection.observers.fastForward({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            ObserverId: this.toProjectionIdValue(projectionId),

            // As for replay, the kernel resolves the observer's own event sequence from its identifier.
            EventSequenceId: ''
        });
        return toFastForwardResult(response);
    }

    /** @inheritdoc */
    fastForwardForModel(readModelType: Constructor): Promise<FastForwardResult> {
        return this.fastForward(this.resolveProjectionIdForModel(readModelType));
    }

    /** @inheritdoc */
    waitTillCaughtUp(projections: Iterable<ProjectionId | string | Constructor>, options?: WaitTillCaughtUpOptions): Promise<ProjectionCaughtUpResult> {
        const targets = [...projections].map(projection => {
            const id = typeof projection === 'function' ? this.resolveProjectionIdForType(projection) : this.toProjectionIdValue(projection);
            return { id, eventSequenceId: this.resolveEventSequenceIdFor(id) };
        });
        return waitForProjectionsCaughtUp(this._connection.observers, this._eventStore, this._namespace, targets, options);
    }

    /** @inheritdoc */
    async query(declaration: string, eventSequenceId: string = EventSequenceId.eventLog.value): Promise<ProjectionQueryResult> {
        const result = await this._connection.projections.preview({
            EventStore: this._eventStore,
            Namespace: this._namespace,
            EventSequenceId: eventSequenceId,
            Declaration: declaration
        });

        if (result.Value1) {
            throw new UnableToQueryProjection(result.Value1.Errors.map(error => error.Message));
        }

        return {
            readModelEntries: result.Value0?.ReadModelEntries ?? []
        };
    }

    private resolveProjectionIdForType(type: Constructor): string {
        const declarative = Array.from(this._declarative).find(([, projectionType]) => projectionType === type)?.[0];
        return declarative ?? this.resolveProjectionIdForModel(type).value;
    }

    private toProjectionIdValue(projectionId: ProjectionId | string): string {
        return typeof projectionId === 'string' ? projectionId : projectionId.value;
    }

    /**
     * Resolves the {@link ProjectionId} of the projection that maintains a specific read model type,
     * from what has already been discovered.
     * @param readModelType - The read model type to resolve for.
     * @returns The resolved {@link ProjectionId}.
     */
    private resolveProjectionIdForModel(readModelType: Constructor): ProjectionId {
        const id = this._runtime.findForModel(readModelType)
            ?? Array.from(this._modelBound).find(([, type]) => type === readModelType)?.[0]
            ?? Array.from(this._declarative).find(([, type]) => getProjectionMetadata(type)?.readModelType === readModelType)?.[0];
        if (id !== undefined) {
            return new ProjectionId(id);
        }

        throw new Error(
            `No projection found for read model '${readModelType.name}'. Make sure discover() has run and the ` +
            'read model is model-bound, or its declarative projection() decorator specifies an explicit readModelType.');
    }

    /**
     * Resolves the event sequence identifier a discovered projection reads from, without requiring
     * its full definition to have been built.
     * @param projectionId - The projection identifier to resolve for.
     * @returns The resolved event sequence identifier.
     */
    private resolveEventSequenceIdFor(projectionId: string, types?: { readonly declarative?: Constructor; readonly modelBound?: Constructor }): string {
        const known = this._runtime.eventSequenceIdFor(projectionId) ?? this._accepted.get(projectionId)?.EventSequenceId;
        if (known !== undefined) return known;

        const modelBoundType = types ? types.modelBound : this._modelBound.get(projectionId);
        const declarativeType = types ? types.declarative : this._declarative.get(projectionId);
        if (!modelBoundType && !declarativeType) return EventSequenceId.eventLog.value;
        const compiled = this.compiler().compile(declarativeType ? [declarativeType] : [], modelBoundType ? [modelBoundType] : []);
        const sequence = compiled.definitions.find(definition => definition.Identifier === projectionId)?.EventSequenceId;
        return sequence ?? EventSequenceId.eventLog.value;
    }

    private compiler(): ProjectionDefinitionCompiler {
        return new ProjectionDefinitionCompiler(this._clientArtifacts, this._defaultSinkTypeId, this._readModelNamingPolicy, this._eventStore);
    }

    private async registerWithRetry(projection: ProjectionDefinition, identifier: string,
        record: (outcome: ProjectionRegistrationOutcome) => void): Promise<void> {
        await registerProjectionWithRetry(this._connection, this._eventStore, this._logger, projection, identifier, undefined, record, undefined, this.observeProjectionCalls?.());
    }

    private resolveModelBoundMetadata(type: Constructor): ResolvedModelBoundMetadata | undefined {
        if (isModelBoundProjection(type)) {
            const identifier = getReadModelId(type);
            return {
                id: new ProjectionId(identifier),
                eventSequenceId: getEventSequenceMetadata(type),
                readModelIdentifier: identifier
            };
        }

        return undefined;
    }
}
