// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AutoMap, ReadModelObserverType, type ProjectionDefinition } from '@cratis/chronicle.contracts';
import { Constructor } from '@cratis/fundamentals';
import { IClientArtifactsProvider } from '../artifacts/index.js';
import { eventSequenceForStore, handledEventTypes, inferSourceStore } from '../eventStoreSubscriptions/resolveObserverEventSequence.js';
import { getEventTypeFor, getEventTypeJsonSchemaFor } from '../events/eventTypeDecorator.js';
import { getTagsFor } from '../events/tagDecorator.js';
import { getReadModelMetadata } from '../readModels/index.js';
import { getReadModelId } from '../readModels/readModel.js';
import { buildReadModelDefinition } from '../readModels/buildReadModelDefinition.js';
import type { ReadModelNamingPolicy } from '../readModels/ReadModelNamingPolicy.js';
import { rootReadModelTypes } from '../readModels/rootReadModelTypes.js';
import { JsonSchemaGenerator } from '../schemas/index.js';
import { WellKnownSinks } from '../sinks/index.js';
import { TypeIntrospector } from '../types/index.js';
import { canonicalStringify } from './canonicalStringify.js';
import { CompiledProjectionDefinitions } from './CompiledProjectionDefinitions.js';
import { captureProjectionProvenance } from './captureProjectionProvenance.js';
import { eventContractPath } from './eventContractPath.js';
import { projectionBuilderRouting } from './declarative/projectionBuilderRouting.js';
import { getProjectionBuilderProvenance } from './declarative/projectionBuilderProvenance.js';
import type { ProjectionCapabilityProvenance } from './ProjectionCapabilityProvenance.js';
import type { ProjectionEventSchema } from './ProjectionEventSchema.js';
import { constantValueExpression } from './constantValueExpression.js';
import { eventContextPropertyExpression } from './eventContextPropertyExpression.js';
import { InvalidEventContextPropertyError } from './InvalidEventContextPropertyError.js';
import { invalidEventContextPropertyInProjection } from './invalidEventContextPropertyInProjection.js';
import { getProjectionMetadata } from './declarative/projection.js';
import { ProjectionBuilderFor } from './declarative/ProjectionBuilderFor.js';
import type { IProjectionFor } from './declarative/IProjectionFor.js';
import type { IProjectionBuilderFor } from './declarative/IProjectionBuilderFor.js';
import {
    applyPropertyMappings, buildChildrenEntry, buildNestedEntry, ChildrenDefinitionLike,
    ContractEventType, ensureFromEntry, FromRecord, getEventTypeMapKey, toContractEventType
} from './modelBound/childrenAndNestedBuilder.js';
import { getChildrenFromMetadata } from './modelBound/childrenFrom.js';
import { getClearWithPropertyMetadata } from './modelBound/clearWith.js';
import { getEventSequenceMetadata } from './modelBound/eventSequence.js';
import { getFromAllMetadata } from './modelBound/fromAll.js';
import { getFromAllEventsMetadata } from './modelBound/fromAllEvents.js';
import { getFromEveryMetadata } from './modelBound/fromEvery.js';
import { getFromEventMetadata } from './modelBound/fromEvent.js';
import { isModelBoundProjection } from './modelBound/isModelBoundProjection.js';
import { getJoinMetadata } from './modelBound/join.js';
import { isNoAutoMap, isPropertyNoAutoMap } from './modelBound/noAutoMap.js';
import { isNested } from './modelBound/nested.js';
import { isNotRewindable } from './modelBound/notRewindable.js';
import { isPassive } from './modelBound/passive.js';
import { getRemovedWithClassMetadata, getRemovedWithPropertyMetadata } from './modelBound/removedWith.js';
import { getRemovedWithJoinClassMetadata, getRemovedWithJoinPropertyMetadata } from './modelBound/removedWithJoin.js';
import { getVariantOfMetadata } from './modelBound/variantOf.js';
import { getEntersOnMetadata } from './modelBound/entersOn.js';
import { getGlobalForMetadata } from './modelBound/globalFor.js';
import { getSetFromMetadata } from './modelBound/setFrom.js';
import { getSetFromContextMetadata } from './modelBound/setFromContext.js';
import { getSetFromTemplateMetadata } from './modelBound/setFromTemplate.js';
import { getSetValueMetadata } from './modelBound/setValue.js';
import { getAddFromMetadata } from './modelBound/addFrom.js';
import { getSubtractFromMetadata } from './modelBound/subtractFrom.js';
import { getCountMetadata } from './modelBound/count.js';
import { getIncrementMetadata } from './modelBound/increment.js';
import { getDecrementMetadata } from './modelBound/decrement.js';
import type { JoinRecord } from './declarative/ProjectionBuilderCore.js';
import { BuiltProjection, crossWireGroups, mergeGlobalHandlers, reclassify, VariantDeclaration } from './VariantReclassifier.js';

/** Compiles discovered projection types into the contracts sent to the kernel, without a connection. */
export class ProjectionDefinitionCompiler {
    private readonly _latestEventTypes = new Map<string, Constructor>();

    /**
     * @param _clientArtifacts - Discovered artifact types used to resolve schemas, variants, and read models.
     * @param _defaultSinkTypeId - Sink identifier for active read models.
     * @param _readModelNamingPolicy - Optional policy naming the container of each read model.
     * @param _currentStore - The store hosting these projections, when known.
     */
    constructor(
        private readonly _clientArtifacts: IClientArtifactsProvider,
        private readonly _defaultSinkTypeId: string,
        private readonly _readModelNamingPolicy?: ReadModelNamingPolicy,
        private readonly _currentStore?: string
    ) {
        for (const type of _clientArtifacts.eventTypes) {
            const event = getEventTypeFor(type);
            const existing = this._latestEventTypes.get(event.id.value);
            if (!existing || getEventTypeFor(existing).generation.value < event.generation.value) {
                this._latestEventTypes.set(event.id.value, type);
            }
        }
    }

    /**
     * Builds all definitions together so variant cross-wiring precedes the final hash.
     * @param declarative - Discovered declarative projection types.
     * @param modelBound - Discovered model-bound read model types.
     * @returns Projection definitions and read-model registrations ready for the wire.
     */
    compile(declarative: Iterable<Constructor>, modelBound: Iterable<Constructor>): CompiledProjectionDefinitions {
        const builtProjections: BuiltProjection[] = [
            ...Array.from(declarative, type => this.buildWithContextValidation(type, () => this.buildDeclarativeDefinition(type),
                getProjectionMetadata(type)?.readModelType)),
            ...Array.from(modelBound, type => this.buildWithContextValidation(type, () => this.buildModelBoundDefinition(type), type))
        ];
        return this.finalize(builtProjections);
    }

    /**
     * Compiles an explicitly supplied read model without requiring artifact discovery.
     * @param readModelType - The read model constructor.
     * @param define - Fluent definition callback; omitted for a model-bound projection.
     * @param identifier - Projection identifier, defaulting to the read model identifier.
     * @returns Validated projection and read model contracts.
     */
    compileFor<TReadModel>(readModelType: Constructor<TReadModel>, define?: (builder: IProjectionBuilderFor<TReadModel>) => void,
        identifier = getReadModelId(readModelType)): CompiledProjectionDefinitions {
        const built = this.buildWithContextValidation(readModelType, () => {
            if (!define) {
                if (!isModelBoundProjection(readModelType)) {
                    throw new Error(`Read model '${readModelType.name}' has no model-bound projection.`);
                }
                return this.buildModelBoundDefinition(readModelType);
            }
            const builder = new ProjectionBuilderFor<TReadModel>();
            define(builder);
            return this.buildFluentDefinition(readModelType.name, identifier, builder, readModelType);
        }, readModelType);
        if (built.variant) {
            throw new Error(`Variant read model '${readModelType.name}' cannot be registered explicitly. Register its variants together through discovery.`);
        }
        return this.finalize([built], new Map([[String(built.definition.ReadModel), readModelType]]));
    }

    private finalize(builtProjections: BuiltProjection[], readModelTypes = new Map<string, Constructor>()): CompiledProjectionDefinitions {
        // A sibling's entering event adds RemovedWith to each variant. Hash only after
        // every variant has been cross-wired, so repeated registrations remain stable.
        crossWireGroups(builtProjections);
        for (const built of builtProjections) {
            built.definition.LastUpdated = { Value: this.computeStableLastUpdated(built.definition) };
        }

        // The generated contract includes fields initialized by the transport encoder. Keep the
        // existing sparse wire objects: adding those default-valued fields would change the payload.
        // Evaluators must tolerate absent optional contract fields (for example NoAutoMapProperties).
        const definitions = builtProjections.map(built => built.definition as unknown as ProjectionDefinition);
        const provenance = new Map<ProjectionDefinition, readonly ProjectionCapabilityProvenance[]>();
        const eventSchemas = new Map<ProjectionDefinition, ReadonlyMap<string, ProjectionEventSchema>>();
        const availableEvents = new Map<string, Constructor>(this._clientArtifacts.eventTypes.map(type => {
            const event = getEventTypeFor(type);
            return [`${event.id.value}:${event.generation.value}`, type] as const;
        }));
        for (let index = 0; index < definitions.length; index++) {
            provenance.set(definitions[index], builtProjections[index].provenance ?? []);
            eventSchemas.set(definitions[index], this.buildEventSchemaCatalog(definitions[index], availableEvents));
        }
        return {
            definitions,
            readModels: this.buildReadModelDefinitions(definitions, readModelTypes),
            provenance,
            eventSchemas
        };
    }

    private buildEventSchemaCatalog(definition: ProjectionDefinition, availableEvents: ReadonlyMap<string, Constructor>): ReadonlyMap<string, ProjectionEventSchema> {
        const catalog = new Map<string, ProjectionEventSchema>();
        collectEventSchemas(definition as unknown as Record<string, unknown>, availableEvents, catalog);
        return catalog;
    }

    private buildWithContextValidation(type: Constructor, build: () => BuiltProjection, readModelType?: Constructor): BuiltProjection {
        try {
            return build();
        } catch (error) {
            if (error instanceof InvalidEventContextPropertyError) {
                const readModel = readModelType ? getReadModelId(readModelType) : type.name;
                throw invalidEventContextPropertyInProjection(error, type.name, readModel);
            }
            throw error;
        }
    }

    private buildReadModelDefinitions(projections: ProjectionDefinition[], readModelTypes: ReadonlyMap<string, Constructor>): ReturnType<typeof buildReadModelDefinition>[] {
        const byReadModel = new Map<string, ReturnType<typeof buildReadModelDefinition>>();
        for (const projection of projections) {
            const readModelIdentifier = projection.ReadModel;
            if (!readModelIdentifier) {
                continue;
            }
            const existing = byReadModel.get(readModelIdentifier);
            if (existing) {
                if (existing.ObserverIdentifier !== projection.Identifier) {
                    throw new Error(`Read model id '${readModelIdentifier}' has multiple projections.`);
                }
                continue;
            }
            const readModelType = readModelTypes.get(readModelIdentifier) ?? this.getReadModelType(readModelIdentifier);
            byReadModel.set(readModelIdentifier, buildReadModelDefinition({
                identifier: readModelIdentifier,
                type: readModelType,
                schema: readModelType
                    ? JSON.stringify(getReadModelMetadata(readModelType)?.schema ?? JsonSchemaGenerator.generate(readModelType))
                    : '{}',
                // Passive projections never write to a materialized sink, so they register with
                // the None sink. This lets the kernel fall through to immediate projection when
                // resolving the instance by key instead of reading an empty sink and returning null.
                sinkTypeId: projection.IsActive === false ? WellKnownSinks.None : this._defaultSinkTypeId,
                observerType: ReadModelObserverType.Projection,
                observerIdentifier: projection.Identifier,
                eventStore: this._currentStore,
                namingPolicy: this._readModelNamingPolicy
            }));
        }
        return Array.from(byReadModel.values());
    }

    private getReadModelType(readModelIdentifier: string): Constructor | undefined {
        const types = [
            ...rootReadModelTypes(this._clientArtifacts),
            ...this._clientArtifacts.projections
                .map(projectionType => getProjectionMetadata(projectionType)?.readModelType)
                .filter((type): type is Constructor => type !== undefined)
        ];
        for (const type of types) {
            if (getReadModelId(type) === readModelIdentifier) return type;
        }
        return undefined;
    }

    private buildDeclarativeDefinition(type: Constructor): BuiltProjection {
        const metadata = getProjectionMetadata(type);
        if (!metadata) {
            throw new Error(`Type '${type.name}' is missing declarative projection metadata.`);
        }

        const builder = new ProjectionBuilderFor<unknown>();
        const instance = new type() as IProjectionFor<unknown>;
        instance.define(builder);
        const built = this.buildFluentDefinition(type.name, metadata.id.value, builder, metadata.readModelType,
            getEventSequenceMetadata(type) ?? metadata.eventSequenceId);
        built.definition.Tags = getTagsFor(type).map(tag => tag.value).sort();
        return built;
    }

    private buildFluentDefinition<TReadModel>(typeName: string, identifier: string, builder: ProjectionBuilderFor<TReadModel>,
        readModelType?: Constructor, explicitSequence?: string): BuiltProjection {
        const definition = builder.build(identifier, typeName);
        const variantDeclaration = builder.getVariantDeclaration();
        const routing = projectionBuilderRouting(builder);
        definition.EventSequenceId = routing.explicitSequence ?? explicitSequence ?? this.inferFluentEventSequence(typeName, routing.eventTypes);
        if (definition.ReadModel === typeName) {
            definition.ReadModel = readModelType
                ? getReadModelId(readModelType)
                : this.inferReadModelIdentifier(builder.getMappedReadModelProperties()) ?? typeName;
        }

        const declarations = getProjectionBuilderProvenance(builder);
        const provenance = captureProjectionProvenance(definition, false,
            new Map([...declarations.keys, ...declarations.children]));
        if (declarations.fromEvery && !provenance.some(entry => entry.contractPath === 'All')) {
            provenance.push({ contractPath: 'All', declaration: '.fromEvery' });
        }
        let variant: VariantDeclaration | undefined;
        if (variantDeclaration) {
            const reclassified = reclassify(
                typeName, definition.From as FromRecord[], definition.Join as JoinRecord[],
                variantDeclaration.enteringEventTypes, variantDeclaration.key);
            definition.From = reclassified.from;
            definition.Join = reclassified.join;
            variant = variantDeclaration;
            provenance.push({ contractPath: 'Variant', declaration: '.variantOf' });
            provenance.push({ contractPath: 'Variant.Key', declaration: '.variantOf' });
            for (const entering of variant.enteringEventTypes) provenance.push({ contractPath: eventContractPath('EntersOn', entering), declaration: '.entersOn' });
        }
        return { typeName, definition, variant, provenance };
    }

    private inferFluentEventSequence(typeName: string, declarations: ReadonlySet<Function>): string {
        const ids = Array.from(declarations, type => getEventTypeFor(type).id.value);
        const registeredTypes = handledEventTypes(ids, this._clientArtifacts.eventTypes);
        return eventSequenceForStore(inferSourceStore(typeName, [...declarations, ...registeredTypes]), this._currentStore);
    }

    private inferReadModelIdentifier(mappedProperties: string[]): string | undefined {
        if (mappedProperties.length === 0) {
            return undefined;
        }
        const matchingReadModels = rootReadModelTypes(this._clientArtifacts)
            .map(type => ({ type, metadata: getReadModelMetadata(type) }))
            .filter(candidate => candidate.metadata)
            .filter(candidate => {
                const readModelProperties = Array.from(candidate.metadata!.members.keys());
                return mappedProperties.every(property => readModelProperties.includes(property));
            });
        if (matchingReadModels.length !== 1) {
            return undefined;
        }
        return matchingReadModels[0].metadata!.id.value;
    }

    private buildModelBoundDefinition(type: Constructor): BuiltProjection {
        if (!isModelBoundProjection(type)) {
            throw new Error(`Type '${type.name}' is missing model-bound projection metadata.`);
        }
        const readModelIdentifier = getReadModelId(type);
        const eventSequenceId = getEventSequenceMetadata(type);
        const properties = TypeIntrospector.getTrackedProperties(type);
        const prototype = type.prototype;
        const collection = createModelBoundCollection(type, prototype, properties);

        collectClassLevelMappings(type, collection);
        for (const property of properties) {
            collectPropertyMappings({ type, prototype }, property, collection);
        }

        const lowering = this.lowerVariant(type, collection);
        const definition: Record<string, unknown> = {
            EventSequenceId: eventSequenceId ?? this.inferModelBoundEventSequence(type.name, lowering.from),
            Identifier: readModelIdentifier,
            ReadModel: readModelIdentifier,
            IsActive: !isPassive(type),
            IsRewindable: !isNotRewindable(type),
            InitialModelState: '{}',
            From: lowering.from,
            Join: lowering.join,
            Children: collection.childrenByProperty,
            FromEvery: [],
            All: collection.all,
            ...(collection.subscribesToAllEvents ? { SubscribesToAllEvents: true } : {}),
            RemovedWith: Array.from(collection.removedWithByEventType.values()),
            RemovedWithJoin: Array.from(collection.removedWithJoinByEventType.values()),
            LastUpdated: { Value: '' },
            Tags: getTagsFor(type).map(tag => tag.value).sort(),
            AutoMap: isNoAutoMap(type) ? AutoMap.Disabled : AutoMap.Enabled,
            NoAutoMapProperties: properties.filter(property => isPropertyNoAutoMap(prototype, property)),
            Nested: collection.nestedByProperty
        };
        const provenance = captureProjectionProvenance(
            { ...definition, From: lowering.preLoweringFrom, Join: lowering.preLoweringJoin }, true, collection.overrides);
        appendLevelProvenance(provenance, collection.overrides);
        promoteFromAllProvenance(provenance, prototype, collection.all);
        if (lowering.variant) appendVariantProvenance(provenance, lowering.variant);
        return { typeName: type.name, definition, variant: lowering.variant, provenance };
    }

    private inferModelBoundEventSequence(typeName: string, from: readonly FromRecord[]): string {
        // Model-bound projections take source ownership from the latest generation of each remaining From clause.
        const eventTypes = from.flatMap(({ Key }) => this._latestEventTypes.get(Key.Id) ?? []);
        return eventSequenceForStore(inferSourceStore(typeName, eventTypes), this._currentStore);
    }

    /**
     * Lowers the collected from/join records for a variant read model, cross-wiring global handlers.
     * Read models that are not variants pass through unchanged.
     */
    private lowerVariant(type: Constructor, collection: ModelBoundCollection): VariantLowering {
        const { fromByEventType, joinByEventType, overrides } = collection;
        const join = Array.from(joinByEventType.values());
        const variantMetadata = getVariantOfMetadata(type);
        if (!variantMetadata) {
            const from = Array.from(fromByEventType.values());
            return { from, join, preLoweringFrom: from, preLoweringJoin: join };
        }
        const enteringEventTypes = getEntersOnMetadata(type).map(entersOn => {
            const contractType = toContractEventType(entersOn.eventType);
            if (entersOn.key) {
                const entry = ensureFromEntry(fromByEventType, entersOn.eventType);
                entry.Value.Key = entersOn.key;
                overrides.set(`${eventContractPath('From', contractType)}.Key`, '@entersOn');
            }
            return contractType;
        });
        const from = Array.from(fromByEventType.values());
        const globalHandlers = this.collectGlobalHandlers(variantMetadata, overrides);
        const memberNames = new Set(getReadModelMetadata(type)?.members.keys() ?? TypeIntrospector.getMembers(type).keys());
        const merged = mergeGlobalHandlers(type.name, memberNames, from, globalHandlers);
        const reclassified = reclassify(type.name, merged, join, enteringEventTypes, variantMetadata.key);
        return {
            from: reclassified.from,
            join: reclassified.join,
            preLoweringFrom: merged,
            preLoweringJoin: join,
            variant: { identity: variantMetadata.identity, key: variantMetadata.key, enteringEventTypes }
        };
    }

    private collectGlobalHandlers(variantMetadata: { identity: Function }, overrides: Map<string, string>): Map<string, FromRecord[]> {
        const globalHandlers = new Map<string, FromRecord[]>();
        for (const handlerType of this._clientArtifacts.globalForHandlers) {
            if (getGlobalForMetadata(handlerType)?.identity !== variantMetadata.identity) continue;
            const records = this.buildFromRecordsForType(handlerType);
            globalHandlers.set(handlerType.name, records);
            recordGlobalHandlerOverrides(records, `@globalFor(${handlerType.name})`, overrides);
        }
        return globalHandlers;
    }

    /**
     * Builds event mappings for a global variant handler without creating a separate projection.
     * @param type - The global handler type containing from-event and property mappings.
     * @returns The event mappings to merge into each matching variant.
     */
    private buildFromRecordsForType(type: Constructor): FromRecord[] {
        const fromByEventType = new Map<string, FromRecord>();
        const fromEvents = getFromEventMetadata(type);
        for (const fromEvent of fromEvents) {
            const fromRecord = createFromRecord(fromEvent);
            fromByEventType.set(getEventTypeMapKey(fromRecord.Key), fromRecord);
        }
        const prototype = type.prototype;
        for (const property of TypeIntrospector.getTrackedProperties(type)) {
            applyPropertyMappings(prototype, property, fromByEventType);
        }
        return Array.from(fromByEventType.values());
    }

    /** Hash the final wire definition, excluding LastUpdated itself, for stable metadata. */
    private computeStableLastUpdated(definition: Record<string, unknown>): string {
        const { LastUpdated: _omit, ...rest } = definition;
        const content = canonicalStringify(rest);
        let hash = 5381;
        for (let i = 0; i < content.length; i++) {
            hash = ((hash << 5) + hash + content.charCodeAt(i)) >>> 0;
        }
        return new Date(hash * 1000).toISOString();
    }
}

function addEventSchema(eventType: ContractEventType, availableEvents: ReadonlyMap<string, Constructor>, catalog: Map<string, ProjectionEventSchema>): void {
    const key = getEventTypeMapKey(eventType);
    const type = availableEvents.get(`${eventType.Id}:${eventType.Generation}`);
    if (type && !catalog.has(key)) {
        // Registration uses this exact schema path. Clone it so a compile or consumer
        // cannot mutate metadata or another compile's catalog.
        catalog.set(key, { eventType: { ...eventType }, schema: structuredClone(getEventTypeJsonSchemaFor(type)) });
    }
}

function collectEventSchemas(node: Record<string, unknown>, availableEvents: ReadonlyMap<string, Constructor>, catalog: Map<string, ProjectionEventSchema>): void {
    const entries = (['From', 'Join', 'RemovedWith', 'RemovedWithJoin'] as const)
        .flatMap(section => node[section] as Array<{ Key: ContractEventType }> ?? []);
    for (const entry of entries) addEventSchema(entry.Key, availableEvents, catalog);
    const fromEventProperty = node.FromEventProperty as { Event?: ContractEventType } | undefined;
    if (fromEventProperty?.Event) addEventSchema(fromEventProperty.Event, availableEvents, catalog);
    const children = (['Children', 'Nested'] as const)
        .flatMap(section => Object.values(node[section] as Record<string, Record<string, unknown>> ?? {}));
    for (const child of children) collectEventSchemas(child, availableEvents, catalog);
}

function recordGlobalHandlerOverrides(records: FromRecord[], declaration: string, overrides: Map<string, string>): void {
    for (const record of records) {
        const path = eventContractPath('From', record.Key);
        overrides.set(path, declaration);
        for (const property of Object.keys(record.Value.Properties)) {
            overrides.set(`${path}.Properties.${property}`, declaration);
        }
    }
}

type JoinEntry = { Key: ContractEventType; Value: { On: string; Properties: Record<string, string>; Key: string } };
type RemovedWithEntry = { Key: ContractEventType; Value: { Key: string; ParentKey: string } };
type RemovedWithJoinEntry = { Key: ContractEventType; Value: { Key: string } };
type SharedMappingCollector = (memberPrototype: object, property: string, destination: ChildrenDefinitionLike['All'], path: string) => void;

/** Mutable accumulators filled while reading the decorators of one model-bound read model. */
interface ModelBoundCollection {
    readonly overrides: Map<string, string>;
    readonly declaredFrom: ReadonlySet<string>;
    readonly fromByEventType: Map<string, FromRecord>;
    readonly joinByEventType: Map<string, JoinEntry>;
    readonly removedWithByEventType: Map<string, RemovedWithEntry>;
    readonly removedWithJoinByEventType: Map<string, RemovedWithJoinEntry>;
    readonly childrenByProperty: Record<string, ChildrenDefinitionLike>;
    readonly nestedByProperty: Record<string, ChildrenDefinitionLike>;
    readonly all: ChildrenDefinitionLike['All'];
    readonly subscribesToAllEvents: boolean;
    readonly collectSharedMapping: SharedMappingCollector;
}

/** The from/join records of a read model before and after variant lowering. */
interface VariantLowering {
    from: FromRecord[];
    join: JoinEntry[];
    preLoweringFrom: FromRecord[];
    preLoweringJoin: JoinEntry[];
    variant?: VariantDeclaration;
}

type ProvenanceEntries = ReturnType<typeof captureProjectionProvenance>;

function createFromRecord(fromEvent: ReturnType<typeof getFromEventMetadata>[number]): FromRecord {
    return {
        Key: toContractEventType(fromEvent.eventType),
        Value: {
            Properties: {},
            Key: fromEvent.constantKey ? constantValueExpression(fromEvent.constantKey) : (fromEvent.key ?? '$eventSourceId'),
            ParentKey: fromEvent.parentKey ?? ''
        }
    };
}

function recordSharedPathOverride(overrides: Map<string, string>, destination: ChildrenDefinitionLike['All'], path: string, declaration: string, includesChildren: boolean): void {
    if (includesChildren) {
        destination.IncludeChildren = true;
        overrides.set(path, declaration);
    } else if (path !== 'All' && !overrides.has(path)) {
        overrides.set(path, declaration);
    }
}

function sharedMappingExpression(mapping: { contextProperty?: string; property?: string }, property: string): string {
    return mapping.contextProperty
        ? eventContextPropertyExpression(mapping.contextProperty)
        : (mapping.property ?? property);
}

function createSharedMappingCollector(overrides: Map<string, string>): SharedMappingCollector {
    return (memberPrototype, property, destination, path) => {
        const fromAllEvents = getFromAllEventsMetadata(memberPrototype, property);
        const fromEvery = getFromEveryMetadata(memberPrototype, property);
        const mapping = fromAllEvents ?? fromEvery ?? (path === 'All' ? getFromAllMetadata(memberPrototype, property) : undefined);
        if (!mapping) return;
        const declaration = fromAllEvents ? '@fromAllEvents' : fromEvery ? '@fromEvery' : '@fromAll';
        recordSharedPathOverride(overrides, destination, path, declaration, Boolean(fromAllEvents));
        destination.Properties[property] = sharedMappingExpression(mapping, property);
        overrides.set(`${path}.Properties.${property}`, declaration);
    };
}

function createModelBoundCollection(type: Constructor, prototype: object, properties: string[]): ModelBoundCollection {
    const overrides = new Map<string, string>();
    const declaredFrom = new Set(getFromEventMetadata(type).map(entry => getEventTypeMapKey(toContractEventType(entry.eventType))));
    const subscribesToAllEvents = properties.some(property => getFromAllEventsMetadata(prototype, property) !== undefined);
    if (subscribesToAllEvents) overrides.set('SubscribesToAllEvents', '@fromAllEvents');
    return {
        overrides,
        declaredFrom,
        fromByEventType: new Map<string, FromRecord>(),
        joinByEventType: new Map<string, JoinEntry>(),
        removedWithByEventType: new Map<string, RemovedWithEntry>(),
        removedWithJoinByEventType: new Map<string, RemovedWithJoinEntry>(),
        childrenByProperty: {},
        nestedByProperty: {},
        all: { Properties: {}, IncludeChildren: false, AutoMap: AutoMap.Inherit },
        subscribesToAllEvents,
        collectSharedMapping: createSharedMappingCollector(overrides)
    };
}

function addRemovedWith(collection: ModelBoundCollection, removed: { eventType: Function; key?: string; parentKey?: string }): void {
    const eventType = toContractEventType(removed.eventType);
    collection.removedWithByEventType.set(getEventTypeMapKey(eventType), {
        Key: eventType,
        Value: { Key: removed.key ?? '$eventSourceId', ParentKey: removed.parentKey ?? '' }
    });
}

function addRemovedWithJoin(collection: ModelBoundCollection, removed: { eventType: Function; key?: string }): void {
    const eventType = toContractEventType(removed.eventType);
    collection.removedWithJoinByEventType.set(getEventTypeMapKey(eventType), {
        Key: eventType,
        Value: { Key: removed.key ?? '$eventSourceId' }
    });
}

function ensureJoinEntry(joinByEventType: Map<string, JoinEntry>, eventTypeConstructor: Function): JoinEntry {
    const eventType = toContractEventType(eventTypeConstructor);
    const key = getEventTypeMapKey(eventType);
    const existing = joinByEventType.get(key);
    if (existing) {
        return existing;
    }
    const created = { Key: eventType, Value: { On: '', Properties: {}, Key: '$eventSourceId' } };
    joinByEventType.set(key, created);
    return created;
}

function collectClassLevelMappings(type: Constructor, collection: ModelBoundCollection): void {
    for (const fromEvent of getFromEventMetadata(type)) {
        const fromRecord = createFromRecord(fromEvent);
        collection.fromByEventType.set(getEventTypeMapKey(fromRecord.Key), fromRecord);
    }
    for (const removed of getRemovedWithClassMetadata(type)) addRemovedWith(collection, removed);
    for (const removed of getRemovedWithJoinClassMetadata(type)) addRemovedWithJoin(collection, removed);
}

function recordMappings(collection: ModelBoundCollection, property: string, metadata: Array<{ eventType: Function }>, declaration: string): void {
    const { overrides, declaredFrom } = collection;
    for (const mapping of metadata) {
        const eventType = toContractEventType(mapping.eventType);
        const path = eventContractPath('From', eventType);
        overrides.set(`${path}.Properties.${property}`, declaration);
        if (!declaredFrom.has(getEventTypeMapKey(eventType)) && !overrides.has(path)) overrides.set(path, declaration);
    }
}

function recordDeclaredMappings(prototype: object, property: string, collection: ModelBoundCollection): void {
    recordMappings(collection, property, getSetFromMetadata(prototype, property), '@setFrom');
    recordMappings(collection, property, getSetFromContextMetadata(prototype, property), '@setFromContext');
    recordMappings(collection, property, getSetFromTemplateMetadata(prototype, property), '@setFromTemplate');
    recordMappings(collection, property, getSetValueMetadata(prototype, property), '@setValue');
    recordMappings(collection, property, getAddFromMetadata(prototype, property), '@addFrom');
    recordMappings(collection, property, getSubtractFromMetadata(prototype, property), '@subtractFrom');
    recordMappings(collection, property, getIncrementMetadata(prototype, property), '@increment');
    recordMappings(collection, property, getDecrementMetadata(prototype, property), '@decrement');
    recordMappings(collection, property, getCountMetadata(prototype, property), '@count');
    for (const [declaration, mappings] of [
        ['@increment', getIncrementMetadata(prototype, property)],
        ['@decrement', getDecrementMetadata(prototype, property)],
        ['@count', getCountMetadata(prototype, property)]
    ] as const) {
        for (const mapping of mappings) {
            if (mapping.constantKey) collection.overrides.set(`${eventContractPath('From', toContractEventType(mapping.eventType))}.Key`, declaration);
        }
    }
}

function collectJoinMappings(prototype: object, property: string, collection: ModelBoundCollection): void {
    for (const mapping of getJoinMetadata(prototype, property)) {
        const entry = ensureJoinEntry(collection.joinByEventType, mapping.eventType);
        entry.Value.On = mapping.on ?? (entry.Value.On || property);
        entry.Value.Properties[property] = mapping.eventPropertyName ?? property;
    }
}

/** A scalar root property clears back to no value when the given event is observed. */
function collectClearWithMappings(prototype: object, property: string, collection: ModelBoundCollection): void {
    for (const clearWith of getClearWithPropertyMetadata(prototype, property)) {
        const entry = ensureFromEntry(collection.fromByEventType, clearWith.eventType);
        entry.Value.Properties[property] = '$null';
        collection.overrides.set(`${eventContractPath('From', toContractEventType(clearWith.eventType))}.Properties.${property}`, '@clearWith');
    }
}

function collectPropertyMappings(owner: { type: Constructor; prototype: object }, property: string, collection: ModelBoundCollection): void {
    const { type, prototype } = owner;
    recordDeclaredMappings(prototype, property, collection);
    applyPropertyMappings(prototype, property, collection.fromByEventType);
    collectJoinMappings(prototype, property, collection);
    for (const removed of getRemovedWithPropertyMetadata(prototype, property)) addRemovedWith(collection, removed);
    for (const removed of getRemovedWithJoinPropertyMetadata(prototype, property)) addRemovedWithJoin(collection, removed);
    const childrenFromList = getChildrenFromMetadata(prototype, property);
    if (childrenFromList.length > 0) {
        collection.childrenByProperty[property] = buildChildrenEntry(type, property, childrenFromList, collection.collectSharedMapping);
    }
    const propertyIsNested = isNested(prototype, property);
    if (propertyIsNested) {
        collection.nestedByProperty[property] = buildNestedEntry(type, property, collection.collectSharedMapping);
    }
    // Nested single-object clearWith is handled by buildNestedEntry instead.
    if (childrenFromList.length === 0 && !propertyIsNested) collectClearWithMappings(prototype, property, collection);
    collection.collectSharedMapping(prototype, property, collection.all, 'All');
}

/**
 * The shared provenance reader captures root capabilities only; preserve the
 * declaring level for child/nested all-event diagnostics collected while reading decorators.
 */
function appendLevelProvenance(provenance: ProvenanceEntries, overrides: ReadonlyMap<string, string>): void {
    for (const [contractPath, declaration] of overrides) {
        if (contractPath.startsWith('Children.') || contractPath.startsWith('Nested.')) {
            provenance.push({ contractPath, declaration });
        }
    }
}

function isDeclaredOnlyByFromAll(prototype: object, all: ChildrenDefinitionLike['All']): boolean {
    const allProperties = Object.keys(all.Properties);
    return !all.IncludeChildren && allProperties.length > 0 && allProperties.every(property =>
        getFromAllMetadata(prototype, property) && !getFromEveryMetadata(prototype, property));
}

function promoteFromAllProvenance(provenance: ProvenanceEntries, prototype: object, all: ChildrenDefinitionLike['All']): void {
    if (!isDeclaredOnlyByFromAll(prototype, all)) return;
    const index = provenance.findIndex(entry => entry.contractPath === 'All');
    if (index >= 0) provenance[index] = { contractPath: 'All', declaration: '@fromAll' };
}

function appendVariantProvenance(provenance: ProvenanceEntries, variant: VariantDeclaration): void {
    provenance.push({ contractPath: 'Variant', declaration: '@variantOf' });
    provenance.push({ contractPath: 'Variant.Key', declaration: '@variantOf' });
    for (const entering of variant.enteringEventTypes) provenance.push({ contractPath: eventContractPath('EntersOn', entering), declaration: '@entersOn' });
}
