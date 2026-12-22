// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ProjectionDefinition } from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import type { CompiledProjectionDefinitions } from '../../projections/CompiledProjectionDefinitions.js';
import { eventContractPath } from '../../projections/eventContractPath.js';
import type { FromRecord, RemovedWithRecord } from '../../projections/declarative/ProjectionBuilderCore.js';
import type { ChildrenDefinitionLike } from '../../projections/modelBound/childrenAndNestedBuilder.js';
import { deserializeReadModel } from '../../readModels/deserializeReadModel.js';
import type { JsonSchema } from '../../schemas/JsonSchema.js';
import type { IReadModelProcessor } from '../IReadModelProcessor.js';
import type { ReadModelState } from '../ReadModelState.js';
import type { ScenarioEvent } from '../ScenarioEvent.js';
import { ProjectionArithmetic } from './ProjectionArithmetic.js';
import { ProjectionCapabilities } from './ProjectionCapabilities.js';
import { ProjectionExpressionEvaluator } from './ProjectionExpressionEvaluator.js';
import { ProjectionJoins } from './ProjectionJoins.js';
import { ProjectionJoinChildrenCapabilities } from './ProjectionJoinChildrenCapabilities.js';
import type { ProjectionJoinRecord } from './ProjectionJoinRecord.js';
import { ProjectionRootMappings } from './ProjectionRootMappings.js';
import { ProjectionRootKeyCapabilities } from './ProjectionRootKeyCapabilities.js';
import { ProjectionValueConverter } from './ProjectionValueConverter.js';
import { ProjectionValueChildrenCapabilities } from './ProjectionValueChildrenCapabilities.js';
import { ProjectionContextChildKeyCapabilities } from './ProjectionContextChildKeyCapabilities.js';
import { ProjectionCompositeChildKeyCapabilities, type CompositeChildIdentity } from './ProjectionCompositeChildKeyCapabilities.js';
import { UnsupportedProjectionOperation } from './UnsupportedProjectionOperation.js';

interface ParentChildKey {
    readonly property: string;
    readonly identifiedBy: string;
    readonly key: string;
}

interface ChildCollection {
    readonly property: string;
    readonly definition: ChildrenDefinitionLike;
    readonly path: string;
    readonly items: JsonSchema;
    readonly leafCollection?: string;
    readonly parent?: ParentChildKey;
}

interface ChildBinding {
    readonly property: string;
    readonly identifiedBy: string;
    readonly key: string;
    readonly from: FromRecord | undefined;
    readonly items: JsonSchema;
    readonly valueProperty?: string;
    readonly leafCollection?: string;
    readonly parent?: ParentChildKey;
}

function* childCollections(schema: JsonSchema, definitions: Record<string, ChildrenDefinitionLike>): Iterable<ChildCollection> {
    for (const [property, definition] of Object.entries(definitions)) {
        const items = schema.properties![property].items!;
        const path = `Children.${property}`;
        // The capability check admits exactly one leaf collection when there is a second level.
        const [leaf] = Object.entries(definition.Children ?? {});
        yield { property, definition, path, items, leafCollection: leaf?.[0] };
        if (!leaf) continue;
        const [leafProperty, leafDefinition] = leaf;
        const parent = { property, identifiedBy: definition.IdentifiedBy, key: leafDefinition.From[0].Value.ParentKey };
        yield { property: leafProperty, definition: leafDefinition, path: `${path}.Children.${leafProperty}`,
            items: items.properties![leafProperty].items!, parent };
    }
}

interface ChildUpdate {
    readonly input: ProjectionInput;
    readonly state: Record<string, unknown>;
    readonly binding: { path: string; declaration: string };
}

interface ProjectionInput {
    readonly event: ScenarioEvent;
    readonly content: unknown;
    readonly schema: JsonSchema;
}

interface ProjectionReplay<TReadModel extends object> {
    readonly states: Map<string, ReadModelState<TReadModel>>;
    readonly engine: Record<string, Record<string, unknown>>;
    readonly joinedEvents: Map<string, { event: ScenarioEvent; content: unknown }>;
}

interface JoinBinding {
    readonly record: ProjectionJoinRecord;
    readonly properties: Record<string, string>;
}

interface ChildJoinBinding {
    readonly record: ProjectionJoinRecord;
    readonly collection: string;
    readonly items: JsonSchema;
}

/** Joined source history is looked up per join event type, so sources shared between joins stay apart. */
function joinedEventKey(eventTypeId: string, sourceId: string): string {
    return JSON.stringify([eventTypeId, sourceId]);
}

/** In-process interpreter of the validated, registered projection contract subset. */
export class ProjectionReadModelProcessor<TReadModel extends object> implements IReadModelProcessor<TReadModel> {
    private readonly _schema: JsonSchema;
    private readonly _initial: Record<string, unknown>;
    private readonly _from: ReadonlyMap<string, FromRecord>;
    private readonly _removed: ReadonlySet<string>;
    private readonly _joins: ReadonlyMap<string, JoinBinding>;
    private readonly _childJoin?: ChildJoinBinding;
    private readonly _children: ReadonlyMap<string, ChildBinding>;
    private readonly _eventSchemas: ReadonlyMap<string, JsonSchema>;
    private readonly _bindings: ReadonlyMap<string, { generation: number; path: string; declaration: string }>;
    private _engineState: Record<string, Record<string, unknown>> = {};
    private _publicRead: Record<string, Record<string, unknown>> = {};

    constructor(private readonly _model: Constructor<TReadModel>, compiled: CompiledProjectionDefinitions, private readonly _definition: ProjectionDefinition) {
        ProjectionCapabilities.validate(compiled, _definition);
        const registration = compiled.readModels.find(entry => entry.Type.Identifier === _definition.ReadModel)!;
        this._schema = JSON.parse(registration.Schema) as JsonSchema;
        this._initial = JSON.parse(_definition.InitialModelState || '{}') as Record<string, unknown>;
        const wire = _definition as unknown as { From: FromRecord[]; RemovedWith: RemovedWithRecord[]; Children?: Record<string, ChildrenDefinitionLike> };
        this._from = new Map((wire.From ?? []).map(entry => [entry.Key.Id, entry]));
        this._removed = new Set((wire.RemovedWith ?? []).map(entry => entry.Key.Id));
        const declarationFor = (path: string) => compiled.provenance.get(_definition)?.find(provenance => provenance.contractPath === path)?.declaration;
        const bindings = [...(wire.From ?? []), ...(wire.RemovedWith ?? [])].map(entry => {
            const section = (wire.From ?? []).includes(entry as FromRecord) ? 'From' : 'RemovedWith';
            const path = eventContractPath(section, entry.Key);
            return [entry.Key.Id, { generation: entry.Key.Generation, path, declaration: declarationFor(path) ?? 'contract' }] as const;
        });
        const joins = (_definition.Join ?? []) as ProjectionJoinRecord[];
        for (const join of joins) {
            const path = eventContractPath('Join', join.Key);
            bindings.push([join.Key.Id, { generation: join.Key.Generation, path, declaration: declarationFor(path) ?? 'contract' }]);
        }
        const children = new Map<string, ChildBinding>();
        for (const { property, definition: child, path: collectionPath, items, leafCollection, parent } of childCollections(this._schema, wire.Children ?? {})) {
            const join = child.Join?.[0] as ProjectionJoinRecord | undefined;
            if (join) {
                const path = `${collectionPath}.${eventContractPath('Join', join.Key)}`;
                this._childJoin = { record: join, collection: property, items };
                bindings.push([join.Key.Id, { generation: join.Key.Generation, path, declaration: declarationFor(collectionPath) ?? 'contract' }]);
            }
            const value = ProjectionValueChildrenCapabilities.definition(child);
            if (value) {
                children.set(value.Event.Id, { property, items, valueProperty: value.PropertyExpression, identifiedBy: '', key: '', from: undefined });
            }
            for (const entry of [...child.From, ...child.RemovedWith]) {
                const from = child.From.includes(entry as FromRecord) ? entry as FromRecord : undefined;
                const path = `${collectionPath}.${eventContractPath(from ? 'From' : 'RemovedWith', entry.Key)}`;
                children.set(entry.Key.Id, { property, identifiedBy: child.IdentifiedBy, key: entry.Value.Key, from, items, leafCollection, parent });
                if (!bindings.some(([id]) => id === entry.Key.Id)) {
                    bindings.push([entry.Key.Id, { generation: entry.Key.Generation, path, declaration: declarationFor(collectionPath) ?? 'contract' }]);
                }
            }
        }
        this._children = children;
        this._bindings = new Map(bindings);
        this._eventSchemas = new Map([...(compiled.eventSchemas.get(_definition) ?? new Map()).values()]
            .map(entry => [entry.eventType.Id, entry.schema]));
        this._joins = new Map(joins.map(record => [record.Key.Id,
            { record, properties: ProjectionJoins.properties(_definition, record, this._eventSchemas.get(record.Key.Id)!, this._schema) }]));
    }

    /** A snapshot of the production-style in-memory sink, for kernel conformance fixtures. */
    get engineState(): Record<string, Record<string, unknown>> { return structuredClone(this._engineState); }
    /** A schema-normalized keyed read, for kernel conformance fixtures. */
    get publicRead(): Record<string, Record<string, unknown>> { return structuredClone(this._publicRead); }

    async process(events: readonly ScenarioEvent[]): Promise<Map<string, ReadModelState<TReadModel>>> {
        this.validateParentFirstChildHistory(events);
        ProjectionJoinChildrenCapabilities.validateHistory(this._definition, events, (path, reason) => {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), path, 'contract', reason);
        });
        for (const event of events) this.rootKey(event);
        const states = new Map<string, ReadModelState<TReadModel>>();
        const engine: Record<string, Record<string, unknown>> = Object.create(null);
        // Replay-local event-sequence lookup. Removal deletes a root, never its joined source history.
        const joinedEvents = new Map<string, { event: ScenarioEvent; content: unknown }>();
        for (const event of events) this.processEvent(event, { states, engine, joinedEvents });
        this._engineState = engine;
        this._publicRead = Object.fromEntries(Object.entries(engine).map(([key, value]) => [key, this.normalize(value)]));
        return states;
    }

    private validateParentFirstChildHistory(events: readonly ScenarioEvent[]): void {
        const parentFirstChildren = new Map([...this._children].filter(([, child]) =>
            ProjectionContextChildKeyCapabilities.matches(child.key) || ProjectionCompositeChildKeyCapabilities.matches(child.key)));
        if (!parentFirstChildren.size) return;
        const initialized = new Set<string>();
        for (const event of events) {
            const typeId = event.context.eventType.id.value;
            if (this._removed.has(typeId)) initialized.delete(event.sourceId);
            else if (this._from.has(typeId)) initialized.add(event.sourceId);
            const child = parentFirstChildren.get(typeId);
            if (child && !initialized.has(event.sourceId)) {
                this.rejectUninitializedParent(event, child);
            }
        }
    }

    private rejectUninitializedParent(event: ScenarioEvent, child: ChildBinding): never {
        const binding = this.bindingFor(event);
        const operation = child.from ? 'creation' : 'removal';
        throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration,
            `${ProjectionCompositeChildKeyCapabilities.matches(child.key) ? 'composite-key' : 'event-context'} child ${operation} before parent '${event.sourceId}' is initialized is not fixture-backed; use a kernel-backed test`);
    }

    private processEvent(event: ScenarioEvent, replay: ProjectionReplay<TReadModel>): void {
        const { engine, states, joinedEvents } = replay;
        const typeId = event.context.eventType.id.value;
        const from = this._from.get(typeId);
        const removed = this._removed.has(typeId);
        const child = this._children.get(typeId);
        const join = this.joinFor(typeId);
        if (![from, removed, child, join].some(Boolean)) {
            this.processAllEvent(event, engine, states);
            return;
        }
        const binding = this.bindingFor(event);
        if (join) {
            this.processJoin(event, join, replay);
            return;
        }
        const source = this.rootKey(event);
        const key = this.keyFor(source);
        if (removed) {
            delete engine[key];
            states.set(event.sourceId, { instance: null, deleted: true });
            return;
        }
        const schema = this._eventSchemas.get(typeId)!;
        this.checkLocalHash(event, from, schema, binding);
        const content = ProjectionValueConverter.eventContent(event.content, schema);
        const initializes = !!from || (!!child?.from && !this._from.size && !this._definition.SubscribesToAllEvents);
        const state = this.stateForEvent(key, event, initializes, engine);
        const input = { event, content, schema };
        if (from) this.applyRoot(from, input, state, joinedEvents);
        if (child) this.applyChild(child, { input, state, binding }, joinedEvents);
        // InMemorySink.ApplyChanges always restores lowercase id after applying mappings.
        state.id = ProjectionValueConverter.convert(key, this._schema.properties!.id);
        engine[key] = state;
        states.set(source, { instance: this.materialize(state), deleted: false });
    }

    private rootKey(event: ScenarioEvent): string {
        return ProjectionRootKeyCapabilities.key(this._definition, event, (path, reason) => {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), path, 'contract', reason);
        });
    }

    private joinFor(typeId: string): JoinBinding | ChildJoinBinding | undefined {
        if (this._childJoin?.record.Key.Id === typeId) return this._childJoin;
        return this._joins.get(typeId);
    }

    private processJoin(event: ScenarioEvent, join: JoinBinding | ChildJoinBinding, replay: ProjectionReplay<TReadModel>): void {
        const { engine, states, joinedEvents } = replay;
        const typeId = event.context.eventType.id.value;
        const schema = this._eventSchemas.get(typeId)!;
        const content = ProjectionValueConverter.eventContent(event.content, schema);
        const input = { event, content, schema };
        joinedEvents.set(joinedEventKey(typeId, event.sourceId), { event, content });
        if ('collection' in join) {
            this.applyChildJoin(join, input, replay);
            return;
        }
        // SetInitialState skips join events: changes are computed against an empty state.
        // Consequently a missing/null string produces no change, even on a populated row.
        const changes: Record<string, unknown> = Object.create(null);
        this.apply(join.properties, input, this._schema, changes);
        for (const [key, state] of Object.entries(engine)) {
            if (state[join.record.Value.On] !== event.sourceId) continue;
            Object.assign(state, changes);
            states.set(key, { instance: this.materialize(state), deleted: false });
        }
    }

    private applyChildJoin(join: ChildJoinBinding, input: ProjectionInput, { engine, states }: ProjectionReplay<TReadModel>): void {
        // The join source identifies a child, never a new root. Write every existing holder.
        for (const [key, state] of Object.entries(engine)) {
            const children = state[join.collection] as Record<string, unknown>[];
            const item = children.find(child => child[join.record.Value.On] === input.event.sourceId);
            if (!item) continue;
            this.apply(join.record.Value.Properties, input, join.items, item);
            states.set(key, { instance: this.materialize(state), deleted: false });
        }
    }

    private checkLocalHash(event: ScenarioEvent, from: FromRecord | undefined, schema: JsonSchema, binding: { path: string; declaration: string }): void {
        // EventScenario hashes client JSON, not kernel-normalized numeric/Guid/date/object JSON.
        if (!event.scenarioLocalHash || !from) return;
        const mapsHash = Object.values(from.Value.Properties ?? {}).some(expression => /^\$eventContext\(Hash(?:\.Value)?\)$/.test(expression));
        const hasUnprovenField = Object.values(schema.properties ?? {}).some(property =>
            !['string', 'boolean'].includes(property.type ?? '') || property.format !== undefined);
        if (mapsHash && hasUnprovenField) {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration,
                'observed Hash mappings for numeric, Guid, date or object event fields are not fixture-backed; use a kernel-backed test');
        }
    }

    private stateForEvent(key: string, event: ScenarioEvent, initializes: boolean, engine: Record<string, Record<string, unknown>>): Record<string, unknown> {
        const state = engine[key];
        // Content-keyed children can create an uninitialized parent when there is a root creator to wait for.
        if (!state) return initializes ? this.initialState(key, event) : this.identityState(key, event, false);
        if (state.__initialized === false && initializes) {
            for (const [name, value] of Object.entries(this.initialValues())) if (!(name in state)) state[name] = value;
            state.__initialized = true;
        }
        return state;
    }

    private applyRoot(from: FromRecord, input: ProjectionInput, state: Record<string, unknown>, joinedEvents: ProjectionReplay<TReadModel>['joinedEvents']): void {
        const properties = this.rootProperties(from, input.schema);
        this.apply(properties, input, this._schema, state);
        for (const [typeId, join] of this._joins) {
            // ResolveJoin is wired only to From clauses that map that join's target (including AutoMap).
            if (!Object.hasOwn(properties, join.record.Value.On)) continue;
            const onValue = state[join.record.Value.On];
            const joined = typeof onValue === 'string' ? joinedEvents.get(joinedEventKey(typeId, onValue)) : undefined;
            if (joined) this.apply(join.properties, { ...joined, schema: this._eventSchemas.get(typeId)! }, this._schema, state);
        }
    }

    private bindingFor(event: ScenarioEvent) {
        const binding = this._bindings.get(event.context.eventType.id.value)!;
        if (event.context.eventType.generation.value !== binding.generation) {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration,
                `seeded event generation ${event.context.eventType.generation.value} differs from subscribed generation ${binding.generation}; multi-generation history requires a kernel-backed test`);
        }
        return binding;
    }

    private processAllEvent(event: ScenarioEvent, engine: Record<string, Record<string, unknown>>, states: Map<string, ReadModelState<TReadModel>>): void {
        if (!this._definition.SubscribesToAllEvents) return;
        const key = this.keyFor(event.sourceId);
        const state = engine[key] ?? this.initialState(key, event);
        // This bounded All block reads only SequenceNumber, never the undeclared payload or AutoMap.
        this.apply(this._definition.All!.Properties, { event, content: event.content, schema: this._schema }, this._schema, state);
        engine[key] = state;
        states.set(event.sourceId, { instance: this.materialize(state), deleted: false });
    }

    private rootProperties(from: FromRecord, schema: JsonSchema): Record<string, string> {
        const explicit = ProjectionRootMappings.explicit(this._definition, from);
        const excluded = this._definition.NoAutoMapProperties ?? [];
        return ProjectionRootMappings.usesAutoMap(this._definition, explicit)
            ? this.withAutoMap(explicit, schema, this._schema, excluded) : explicit;
    }

    private keyFor(source: string): string {
        const identifier = this._schema.properties!.id;
        const canonical = String(ProjectionValueConverter.convert(source, identifier));
        if (identifier.format === 'guid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(source)) {
            throw new RangeError(`Projection event source '${source}' is not a canonical GUID identifier.`);
        }
        if (canonical !== source) throw new RangeError(`Projection event source '${source}' is not a canonical ${identifier.type} identifier.`);
        return canonical;
    }

    private applyChild(child: ChildBinding, update: ChildUpdate, joinedEvents: ProjectionReplay<TReadModel>['joinedEvents']): void {
        const { input, state, binding } = update;
        const { content, schema: eventSchema } = input;
        if (child.valueProperty) {
            this.appendValueChild(child, content, state, binding);
            return;
        }
        const owner = this.childOwner(child, update);
        const identity = this.childIdentity(child, input, binding);
        const childJoin = this._childJoin;
        if (childJoin && (state.__initialized !== true || identity === state.id)) {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration,
                'joins inside children require an initialized parent and different root and child identifiers; use a kernel-backed test for other histories');
        }
        const collection = (owner[child.property] ??= []) as Record<string, unknown>[];
        const index = collection.findIndex(item => typeof identity === 'string'
            ? item[child.identifiedBy] === identity
            : ProjectionCompositeChildKeyCapabilities.equal(item[child.identifiedBy], identity));
        if (!child.from) {
            if (index >= 0) collection.splice(index, 1);
            return;
        }
        const item = index >= 0 ? collection[index] : this.addChild(child, identity, collection);
        // Validation admits only the identifier mapping explicitly; other fields come from same-name AutoMap.
        // Kernel AutoMap is schema-driven: an untyped child item schema maps nothing (children-untyped-items).
        const properties = child.items.properties ? this.withAutoMap({}, eventSchema, child.items, [child.identifiedBy]) : {};
        this.apply(properties, input, child.items, item);
        if (childJoin && typeof identity === 'string') this.backfillChildJoin(childJoin, identity, item, joinedEvents);
    }

    private backfillChildJoin(join: ChildJoinBinding, identity: string, item: Record<string, unknown>, joinedEvents: ProjectionReplay<TReadModel>['joinedEvents']): void {
        const typeId = join.record.Key.Id;
        const joined = joinedEvents.get(joinedEventKey(typeId, identity));
        if (joined) this.apply(join.record.Value.Properties, { ...joined, schema: this._eventSchemas.get(typeId)! }, join.items, item);
    }

    private addChild(child: ChildBinding, identity: string | CompositeChildIdentity, collection: Record<string, unknown>[]): Record<string, unknown> {
        const item: Record<string, unknown> = { [child.identifiedBy]: identity };
        if (child.leafCollection) item[child.leafCollection] = [];
        collection.push(item);
        return item;
    }

    private childOwner(child: ChildBinding, { input, state, binding }: ChildUpdate): Record<string, unknown> {
        const { parent, leafCollection } = child;
        if (!parent && !leafCollection) return state;
        if (state.__initialized !== true) {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration,
                'two levels of children require an initialized root; use a kernel-backed test for missing parents');
        }
        if (!parent) return state;
        const owner = this.findParent(parent, input.content, state);
        if (!owner) {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration,
                `parent key '${parent.key}' does not identify an existing child on the event source; use a kernel-backed test for missing parents`);
        }
        return owner;
    }

    private findParent(parent: ParentChildKey, content: unknown, state: Record<string, unknown>): Record<string, unknown> | undefined {
        const parentKey = ProjectionExpressionEvaluator.pathValue(content, parent.key);
        if (typeof parentKey !== 'string') return undefined;
        const collection = state[parent.property] as Record<string, unknown>[] | undefined;
        return collection?.find(item => item[parent.identifiedBy] === parentKey);
    }

    private childIdentity(child: ChildBinding, input: ProjectionInput, binding: { path: string; declaration: string }): string | CompositeChildIdentity {
        const composite = ProjectionCompositeChildKeyCapabilities.matches(child.key);
        if (composite) {
            const identity = ProjectionCompositeChildKeyCapabilities.value(child.key, input.content);
            if (identity) return identity;
        } else {
            const identity = ProjectionContextChildKeyCapabilities.value(child.key, input.content, input.event.context);
            if (typeof identity === 'string') return identity;
        }
        const reason = composite
            ? 'does not provide two supported plain-string parts in the seeded event; unsupported or missing child keys require a kernel-backed test'
            : 'has no string value in the seeded event; missing child keys require a kernel-backed test';
        throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration, `child key '${child.key}' ${reason}`);
    }

    private appendValueChild(child: ChildBinding, content: unknown, state: Record<string, unknown>, binding: { path: string; declaration: string }): void {
        const value = ProjectionExpressionEvaluator.pathValue(content, child.valueProperty!);
        if (typeof value !== 'string') {
            throw new UnsupportedProjectionOperation(String(this._definition.ReadModel), binding.path, binding.declaration,
                `value child property '${child.valueProperty}' has no string value in the seeded event; missing or null value children require a kernel-backed test`);
        }
        const collection = (state[child.property] ??= []) as string[];
        collection.push(value);
    }

    private withAutoMap(explicit: Record<string, string>, eventSchema: JsonSchema, target: JsonSchema, exclusions: readonly string[]): Record<string, string> {
        const properties = { ...explicit };
        const mapped = new Set([...Object.keys(properties), ...exclusions].map(name => name.toLowerCase()));
        for (const source of Object.keys(eventSchema.properties ?? {})) {
            const destination = Object.keys(target.properties ?? {}).find(name => name.toLowerCase() === source.toLowerCase());
            if (destination && !mapped.has(destination.toLowerCase())) {
                properties[destination] = source;
                mapped.add(destination.toLowerCase());
            }
        }
        return properties;
    }

    private apply(properties: Record<string, string>, { content, event }: ProjectionInput, target: JsonSchema, state: Record<string, unknown>): void {
        for (const [destination, expression] of Object.entries(properties)) {
            const arithmetic = ProjectionArithmetic.isArithmetic(expression);
            const value = arithmetic
                ? ProjectionArithmetic.value(expression, content, target.properties![destination], state[destination])
                : ProjectionExpressionEvaluator.value(expression, content, event.context, target.properties![destination]);
            // Zero arithmetic on an absent accumulator is no change, just like null on an absent scalar.
            if (this.isZeroInitialization(arithmetic, value, state[destination])) continue;
            if (value !== null || state[destination] !== undefined) state[destination] = value;
        }
    }

    private isZeroInitialization(arithmetic: boolean, value: unknown, current: unknown): boolean {
        return arithmetic && value === 0 && current === undefined;
    }

    private initialValues(): Record<string, unknown> {
        const initial: Record<string, unknown> = Object.create(null);
        if (Object.keys(this._initial).length) {
            return Object.assign(initial, ProjectionValueConverter.convert(structuredClone(this._initial), this._schema, false, false));
        }
        for (const [name, property] of Object.entries(this._schema.properties ?? {})) {
            if (property.type === 'array') initial[name] = [];
        }
        return initial;
    }

    private initialState(key: string, event: ScenarioEvent): Record<string, unknown> {
        return Object.assign(this.initialValues(), this.identityState(key, event, true));
    }

    private identityState(key: string, event: ScenarioEvent, initialized: boolean): Record<string, unknown> {
        const state: Record<string, unknown> = Object.create(null);
        state.id = ProjectionValueConverter.convert(key, this._schema.properties!.id);
        state.__subject = event.context.subject ?? this.rootKey(event);
        state.__initialized = initialized;
        return state;
    }

    private normalize(state: Record<string, unknown>): Record<string, unknown> {
        const result: Record<string, unknown> = Object.create(null);
        for (const [name, schema] of Object.entries(this._schema.properties ?? {})) {
            const value = state[name] ?? ProjectionValueConverter.defaultValue(schema);
            if (value !== undefined && value !== null) result[name] = value;
        }
        return result;
    }

    private materialize(state: Record<string, unknown>): TReadModel {
        return deserializeReadModel(this._model, JSON.stringify(this.normalize(state)));
    }
}
