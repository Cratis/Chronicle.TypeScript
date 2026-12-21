// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { DefaultClientArtifactsProvider } from '../artifacts/DefaultClientArtifactsProvider.js';
import { TypeDiscoverer } from '../types/TypeDiscoverer.js';
import { TypeIntrospector } from '../types/TypeIntrospector.js';
import type { AppendOptions } from '../eventSequences/AppendOptions.js';
import type { AppendResult } from '../eventSequences/AppendResult.js';
import type { EventForEventSourceId } from '../eventSequences/EventForEventSourceId.js';
import type { AppendedEvent } from '../events/AppendedEvent.js';
import type { IEventSequence } from '../eventSequences/IEventSequence.js';
import type { IEventLog } from '../eventSequences/IEventLog.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { getEventTypeFor, getEventTypeMetadata } from '../events/eventTypeDecorator.js';
import { compileConstraints } from '../events/constraints/Constraints.js';
import type { UniqueConstraintCapture } from '../events/constraints/UniqueConstraintBuilder.js';
import type { ConstraintCapture } from '../events/constraints/ConstraintBuilder.js';
import { getClosesStreamMetadata } from '../events/constraints/closesStream.js';
import { getUniqueEventMetadata, getUniquePropertyMetadata } from '../events/constraints/unique.js';
import { getRemovedConstraintNames } from '../events/constraints/removeConstraint.js';
import { getConstraintMetadata } from '../events/constraints/constraint.js';
import { InProcessConstraints } from './InProcessConstraints.js';
import { supportsPropertyOverlap } from './PropertyDefinitionSupport.js';
import { supportsMeasuredKeySchema } from './MeasuredConstraintKeys.js';
import type { EventScenarioOptions } from './EventScenarioOptions.js';
import { EventScenarioGivenBuilder } from './EventScenarioGivenBuilder.js';
import { EventScenarioWhenBuilder } from './EventScenarioWhenBuilder.js';
import { InProcessEventSequence } from './InProcessEventSequence.js';
import { registerScenarioSeed } from './EventScenarioSeed.js';
import { UnsupportedEventSequenceOperation } from './UnsupportedEventSequenceOperation.js';

function hasPlainScalarSchemas(schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>): boolean {
    return schemas.every(schema => ['string', 'boolean'].includes(schema?.type ?? '') && schema?.format === undefined);
}

function hasCombinedKeySchemas(schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>): boolean {
    return schemas.every(schema => schema?.type === 'string' && (schema.format === undefined || schema.format === 'guid') ||
        schema?.type === 'number' && schema.format === undefined);
}

function isGuidOrNumericKey(schema: { type?: string; format?: string } | undefined): boolean {
    return schema?.format === 'guid' || schema?.type === 'number';
}

function validateExtendedDefinition(name: string, unique: UniqueConstraintCapture | undefined,
    constructors: ReadonlyMap<string, Function>): void {
    if (!unique) return;
    const schemas = unique.eventDefinitions.flatMap(entry => propertySchemas(entry, constructors));
    if (!schemas.some(isGuidOrNumericKey)) return;
    const reason = extendedDefinitionFailure(unique, schemas, constructors);
    if (reason) throw new UnsupportedEventSequenceOperation('artifacts.constraints', name, reason);
}

function extendedDefinitionFailure(unique: UniqueConstraintCapture, schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>,
    constructors: ReadonlyMap<string, Function>): string | undefined {
    if (schemas.some(schema => schema?.type === 'boolean')) {
        return 'Boolean keys mixed with Guid or numeric keys in one definition are not fixture-backed.';
    }
    const removers = removalEventTypeIds(unique);
    if (unique.eventDefinitions.some(entry => removers.includes(entry.eventTypeId))) {
        return 'Guid and numeric keys with covered-and-removal events are not fixture-backed.';
    }
    if (hasUnsupportedFieldlessRemoval(unique, constructors, removers)) {
        return 'Guid and numeric keys with fieldless removal events are not fixture-backed.';
    }
    return undefined;
}

function removalEventTypeIds(unique: UniqueConstraintCapture): string[] {
    return [unique.removedWithEventTypeId, ...(unique.removedWithEventTypeIds ?? [])].filter((id): id is string => id !== undefined);
}

type KeySchemaOptions = { scoped: boolean; isolated: boolean; definitions: number; ignoreCasing: boolean };

function validateKeySchemas(name: string, schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>,
    options: KeySchemaOptions): void {
    validateStructuredKeySchemas(name, schemas);
    const fail = (reason: string) => { throw new UnsupportedEventSequenceOperation('artifacts.constraints', name, reason); };
    if (options.scoped && !hasSupportedScopeSchemas(schemas)) {
        fail('Scoped property keys must be schema-backed strings, booleans, Guids or unformatted numbers.');
    }
    validateIndividualKeySchemas(name, schemas, options);
    const reason = combinedKeySchemaFailure(schemas, options);
    if (reason) fail(reason);
}

// The structured-key guards in constraints-field-types.json record false duplicates across sources.
const structuredKeyTypeNames = new Map<string | undefined, string>([
    ['object', 'System.Dynamic.ExpandoObject'],
    ['array', 'System.Object[]']
]);

function validateStructuredKeySchemas(name: string, schemas: ReadonlyArray<{ type?: string } | undefined>): void {
    for (const schema of schemas) {
        const type = schema?.type;
        const typeName = structuredKeyTypeNames.get(type);
        if (!typeName) continue;
        throw new UnsupportedEventSequenceOperation('artifacts.constraints', name,
            `Unique ${type} keys are unsupported: the pinned Chronicle kernel uses the type name ${typeName} instead of the value, so distinct values collide.`);
    }
}

function combinedKeySchemaFailure(schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>,
    options: KeySchemaOptions): string | undefined {
    if (schemas.some(isGuidOrNumericKey) && !supportsGuidNumericDefinition(schemas, options)) {
        return 'Guid and numeric keys require one definition; combined keys require unformatted numbers or Guids.';
    }
    if (options.ignoreCasing && !hasPlainStringSchemas(schemas)) return 'Case-insensitive keys must be schema-backed strings.';
    if (schemas.length > 1 && !hasCombinedKeySchemas(schemas)) {
        return 'Every property of a composite key must be a schema-backed string, Guid or unformatted number.';
    }
    return undefined;
}

function propertySchemas(entry: UniqueConstraintCapture['eventDefinitions'][number], constructors: ReadonlyMap<string, Function>) {
    return entry.properties.map(property => getEventTypeMetadata(constructors.get(entry.eventTypeId)!)?.schema.properties?.[property]);
}

function validateIndividualKeySchemas(name: string, schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>,
    options: KeySchemaOptions): void {
    for (const schema of schemas) {
        if (!supportsMeasuredKeySchema(schema, options, schemas.length)) {
            throw new UnsupportedEventSequenceOperation('artifacts.constraints', name,
                `Unique keys with schema ${schema?.type ?? 'missing'}/${schema?.format ?? 'unformatted'} are not fixture-backed; date, object and other numeric formats require a kernel-backed test.`);
        }
    }
}

function hasSupportedScopeSchemas(schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>): boolean {
    return hasPlainScalarSchemas(schemas) || hasCombinedKeySchemas(schemas);
}

function supportsGuidNumericDefinition(schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>,
    options: { definitions: number; isolated: boolean }): boolean {
    return options.definitions === 1 && (options.isolated || hasCombinedKeySchemas(schemas));
}

function hasPlainStringSchemas(schemas: ReadonlyArray<{ type?: string; format?: string } | undefined>): boolean {
    return schemas.every(schema => schema?.type === 'string' && schema.format === undefined);
}

function supportsFieldlessPropertyRemoval(unique: UniqueConstraintCapture | undefined, constructors: ReadonlyMap<string, Function>): boolean {
    return !!unique && !unique.ignoreCasing && unique.eventDefinitions.every(entry => supportsFieldlessProperty(entry, constructors));
}

function supportsFieldlessProperty(entry: UniqueConstraintCapture['eventDefinitions'][number], constructors: ReadonlyMap<string, Function>): boolean {
    if (entry.properties.length !== 1) return false;
    const field = propertySchemas(entry, constructors)[0];
    return field?.type === 'string' || field?.type === 'number';
}

function hasUnsupportedFieldlessRemoval(unique: UniqueConstraintCapture | undefined, constructors: ReadonlyMap<string, Function>,
    removedWith: readonly (string | undefined)[]): boolean {
    return !supportsFieldlessPropertyRemoval(unique, constructors) && removedWith.some(id => isFieldless(id, constructors));
}

function isFieldless(id: string | undefined, constructors: ReadonlyMap<string, Function>): boolean {
    const type = id === undefined ? undefined : constructors.get(id);
    return type !== undefined && Object.keys(getEventTypeMetadata(type)?.schema.properties ?? {}).length === 0;
}

function constraintReferences(capture: ConstraintCapture): { ids: (string | undefined)[]; removedWith: (string | undefined)[] } {
    if (capture.closesStream) return { ids: capture.closesStream.eventTypeIds, removedWith: capture.closesStream.reopenedByEventTypeIds };
    return {
        ids: capture.uniqueConstraint?.eventDefinitions.map(entry => entry.eventTypeId) ??
            capture.uniqueEventType?.eventTypeIds ?? [capture.uniqueEventType?.eventTypeId],
        removedWith: [...(capture.uniqueConstraint?.removedWithEventTypeIds ?? []),
            capture.uniqueConstraint?.removedWithEventTypeId, ...(capture.uniqueEventType?.removedWithEventTypeIds ?? [])]
    };
}

function validateScenarioDefinition(name: string, capture: ConstraintCapture,
    options: { selectedIds: ReadonlySet<string>; constructors: ReadonlyMap<string, Function>; definitions: number }): void {
    const { selectedIds, constructors, definitions } = options;
    const { ids, removedWith } = constraintReferences(capture);
    if (hasUnselectedReferences([...ids, ...removedWith], selectedIds)) {
        throw new UnsupportedEventSequenceOperation('artifacts.constraints', name,
            'Every constrained event type must be in the selected catalog. Claiming and removal references must be complete.');
    }
    const scoped = Object.values(capture.scope).some(Boolean);
    if (scoped && hasUnsupportedFieldlessRemoval(capture.uniqueConstraint, constructors, removedWith)) {
        throw new UnsupportedEventSequenceOperation('artifacts.constraints', name,
            'Scoped fieldless removers require a case-sensitive single-property unique constraint with string, Guid or numeric keys; other combinations are not fixture-backed.');
    }
    validateExtendedDefinition(name, capture.uniqueConstraint, constructors);
    for (const entry of capture.uniqueConstraint?.eventDefinitions ?? []) {
        const schemas = propertySchemas(entry, constructors);
        validateKeySchemas(name, schemas, { scoped, definitions,
            isolated: isIsolatedPropertyDefinition(capture.uniqueConstraint!, scoped, removedWith),
            ignoreCasing: capture.uniqueConstraint!.ignoreCasing });
    }
}

function hasUnselectedReferences(ids: readonly (string | undefined)[], selectedIds: ReadonlySet<string>): boolean {
    return ids.some(id => id !== undefined && !selectedIds.has(id));
}

function isIsolatedPropertyDefinition(unique: UniqueConstraintCapture, scoped: boolean, removedWith: readonly (string | undefined)[]): boolean {
    return !scoped && unique.eventDefinitions.length === 1 && !removedWith.some(id => id !== undefined);
}

function scenarioConstraints(definitions: ReadonlyMap<string, ConstraintCapture>, selectedIds: ReadonlySet<string>,
    constructors: ReadonlyMap<string, Function>, sequenceId: string): InProcessConstraints {
    // Other-sequence definitions neither validate nor index this sequence.
    const applicable = new Map([...definitions].filter(([, capture]) =>
        !capture.eventSequences?.length || capture.eventSequences.includes(sequenceId)));
    const inapplicable = new Set([...definitions.keys()].filter(name => !applicable.has(name)));
    const ignoredRemovals = new Set([...definitions].filter(([name]) => inapplicable.has(name)).flatMap(([, capture]) =>
        [capture.uniqueConstraint?.removedWithEventTypeId, ...(capture.uniqueConstraint?.removedWithEventTypeIds ?? [])]
            .filter((id): id is string => id !== undefined)));
    const schemas = new Map([...constructors].filter(([id]) => selectedIds.has(id)).map(([id, type]) => [id, getEventTypeMetadata(type)!.schema]));
    const constraints = new InProcessConstraints(applicable, schemas, inapplicable, ignoredRemovals);
    const count = supportsPropertyOverlap(applicable, schemas) ? 1 : applicable.size;
    for (const [name, capture] of applicable) validateScenarioDefinition(name, capture, { selectedIds, constructors, definitions: count });
    return constraints;
}

function hasConstraintDecorators(type: Function): boolean {
    return getClosesStreamMetadata(type) !== undefined || getUniqueEventMetadata(type) !== undefined || getRemovedConstraintNames(type).length > 0 ||
        TypeIntrospector.getTrackedProperties(type).some(property => getUniquePropertyMetadata(type, property) !== undefined);
}

type ScenarioConstraints = {
    names: ReadonlySet<string>;
    forSequence(sequenceId: string): InProcessConstraints;
};

function withConstraintErrors<T>(compile: () => T): T {
    try {
        return compile();
    } catch (error) {
        if (error instanceof UnsupportedEventSequenceOperation) throw error;
        throw new UnsupportedEventSequenceOperation('artifacts.constraints', 'compiler', `Invalid constraint definition: ${String(error)}.`);
    }
}

function compileScenarioConstraints(eventTypes: Constructor[], discoveredArtifacts: DefaultClientArtifactsProvider | undefined,
    discovered: Constructor[] | undefined): ScenarioConstraints {
    validateConstraintMetadata(discovered ?? []);
    const { definitions, selectedIds, constructorsById } = withConstraintErrors(() => {
        // Keep global decorator contributions. A shadowed ID is accepted only when neither
        // constructor has constraint decorators, so either one compiles to the same constraints.
        const compiledEventTypes = [...new Set([...(discoveredArtifacts?.eventTypes ?? []), ...eventTypes])];
        const constructorsById = constraintConstructors(compiledEventTypes);
        const compiled = compileConstraints({ eventTypes: [...constructorsById.values()], constraints: discovered ?? [] });
        const selectedIds = new Set(eventTypes.map(type => getEventTypeFor(type).id.value));
        const definitions = discoveredArtifacts ? new Map([...compiled].filter(([, capture]) => referencesSelectedType(capture, selectedIds))) : compiled;
        validateRemovalReferences(eventTypes, definitions);
        return { definitions, selectedIds, constructorsById };
    });
    return {
        names: new Set(definitions.keys()),
        forSequence: sequenceId => withConstraintErrors(() => scenarioConstraints(definitions, selectedIds, constructorsById, sequenceId))
    };
}

function validateConstraintMetadata(discovered: Constructor[]): void {
    for (const type of discovered) {
        if (!getConstraintMetadata(type)) throw new UnsupportedEventSequenceOperation('artifacts.constraints', type.name,
            'Every selected constraint must have @constraint metadata.');
    }
}

function constraintConstructors(eventTypes: Constructor[]): Map<string, Constructor> {
    const constructors = new Map<string, Constructor>();
    for (const type of eventTypes) {
        const id = getEventTypeFor(type).id.value;
        const previous = constructors.get(id);
        if (hasConflictingConstraintDecorators(previous, type)) {
            throw new UnsupportedEventSequenceOperation('artifacts.eventTypes', id,
                'Conflicting constructors share an event type ID; constraint discovery cannot choose one.');
        }
        constructors.set(id, type);
    }
    return constructors;
}

function hasConflictingConstraintDecorators(previous: Function | undefined, type: Function): boolean {
    return previous !== undefined && previous !== type && (hasConstraintDecorators(previous) || hasConstraintDecorators(type));
}

function referencesSelectedType(capture: ConstraintCapture, selectedIds: ReadonlySet<string>): boolean {
    const { ids, removedWith } = constraintReferences(capture);
    return [...ids, ...removedWith].some(id => id !== undefined && selectedIds.has(id));
}

function validateRemovalReferences(eventTypes: Constructor[], definitions: ReadonlyMap<string, ConstraintCapture>): void {
    for (const type of eventTypes) {
        for (const name of getRemovedConstraintNames(type)) {
            if (!definitions.has(name)) {
                throw new UnsupportedEventSequenceOperation('artifacts.constraints', name,
                    'Unresolved removal constraint name in the selected catalog.');
            }
        }
    }
}

type ScenarioArtifacts = NonNullable<EventScenarioOptions['artifacts']>;

type ScenarioSelection = {
    selectedArtifacts: ScenarioArtifacts | undefined;
    selectedConstraints: Constructor[] | undefined;
    artifacts: ScenarioArtifacts;
    eventTypes: Constructor[];
};

function resolveScenarioConstraints(options: EventScenarioOptions, selection: ScenarioSelection): ScenarioConstraints | undefined {
    const { selectedArtifacts, selectedConstraints, artifacts, eventTypes } = selection;
    rejectEmptyConstraintCatalog(options, selectedConstraints);
    const discoveredArtifacts = selectedArtifacts && selectedConstraints === undefined
        ? new DefaultClientArtifactsProvider(TypeDiscoverer.default) : undefined;
    const discovered = selectedConstraints ?? discoveredArtifacts?.constraints ?? artifacts.constraints;
    return options.constraints === 'disabled' ? undefined
        : compileScenarioConstraints(eventTypes, discoveredArtifacts, discovered);
}

function rejectEmptyConstraintCatalog(options: EventScenarioOptions, selectedConstraints: readonly Constructor[] | undefined): void {
    if (selectedConstraints?.length === 0 && options.constraints !== 'disabled') {
        throw new UnsupportedEventSequenceOperation('artifacts.constraints', 'empty constraint catalog',
            'An empty selected catalog cannot silently disable constraint discovery; set constraints: disabled explicitly.');
    }
}

function rejectEventTypeMigrations(artifacts: ScenarioArtifacts): void {
    if (artifacts.eventTypeMigrations?.length) {
        throw new UnsupportedEventSequenceOperation('artifacts.eventTypeMigrations', artifacts.eventTypeMigrations.map(type => type.name).join(', '),
            'Migrations are not fixture-backed.');
    }
}

/** The selected event types and compiled constraints of an in-process scenario or event store. */
export type ScenarioCatalog = {
    readonly eventTypes: Constructor[];
    readonly constraintNames: ReadonlySet<string>;
    /** The constraints that validate and index the given sequence, or undefined when constraints are disabled. */
    constraintsFor(sequenceId: string): InProcessConstraints | undefined;
};

/**
 * Internal to the testing harness: select the event types and compile the constraints for the options, validating
 * the event log's constraints up front. Other sequences compile theirs on first use.
 * @param options - The scenario options.
 * @returns The {@link ScenarioCatalog}.
 */
export function resolveScenarioCatalog(options: EventScenarioOptions): ScenarioCatalog {
    const selectedArtifacts = options.artifacts;
    const selectedConstraints = selectedArtifacts?.constraints;
    const artifacts = selectedArtifacts ?? new DefaultClientArtifactsProvider(TypeDiscoverer.default);
    const eventTypes = [...artifacts.eventTypes];
    const constraints = resolveScenarioConstraints(options, { selectedArtifacts, selectedConstraints, artifacts, eventTypes });
    const eventLog = EventSequenceId.eventLog.value;
    const eventLogConstraints = constraints?.forSequence(eventLog);
    rejectEventTypeMigrations(artifacts);
    return {
        eventTypes,
        constraintNames: constraints?.names ?? new Set(),
        constraintsFor: sequenceId => sequenceId === eventLog ? eventLogConstraints : constraints?.forSequence(sequenceId)
    };
}

/** A kernel-free, fixture-bounded append scenario. No observer runs automatically. */
export class EventScenario {
    readonly eventSequence: IEventSequence;
    readonly given: EventScenarioGivenBuilder;
    readonly when: EventScenarioWhenBuilder;

    constructor(options: EventScenarioOptions = {}) {
        const catalog = resolveScenarioCatalog(options);
        const sequence = new InProcessEventSequence(options, catalog.eventTypes, catalog.constraintsFor(EventSequenceId.eventLog.value));
        this.eventSequence = sequence;
        registerScenarioSeed(this, (source, events, options) => sequence.seed(source, events, options));
        this.given = new EventScenarioGivenBuilder(this);
        this.when = new EventScenarioWhenBuilder(this);
    }

    /** Alias for the default event-log sequence only. */
    get eventLog(): IEventLog {
        if (this.eventSequence.id.value !== EventSequenceId.eventLog.value) {
            throw new UnsupportedEventSequenceOperation('eventLog', this.eventSequence.id.value, 'Only the default sequence is an event log.');
        }
        return this.eventSequence;
    }
    async append(source: string, event: object, options?: AppendOptions): Promise<AppendResult> {
        return this.eventSequence.append(source, event, options);
    }
    appendMany(source: string, events: object[], options?: AppendOptions): Promise<AppendResult[]>;
    appendMany(events: EventForEventSourceId[], options?: AppendOptions): Promise<AppendResult[]>;
    async appendMany(sourceOrEvents: string | EventForEventSourceId[], eventsOrOptions?: object[] | AppendOptions, options?: AppendOptions): Promise<AppendResult[]> {
        if (typeof sourceOrEvents === 'string') {
            return this.eventSequence.appendMany(sourceOrEvents, eventsOrOptions as object[], options);
        }
        return this.eventSequence.appendMany(sourceOrEvents, eventsOrOptions as AppendOptions | undefined);
    }
    get results(): readonly AppendResult[] { return (this.eventSequence as InProcessEventSequence).results; }
    get appendedEvents(): readonly AppendedEvent[] { return (this.eventSequence as InProcessEventSequence).appendedEvents; }

    /** Assertion view, not a callable Promise-like then method. */
    get then(): { readonly results: readonly AppendResult[]; readonly appendedEvents: readonly AppendedEvent[] } {
        return { results: this.results, appendedEvents: this.appendedEvents };
    }
}
