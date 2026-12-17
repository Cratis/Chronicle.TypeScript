// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field, type Constructor } from '@cratis/fundamentals';
import { eventType } from '../../../../events/eventTypeDecorator.js';
import { CompositeKeyBuilder } from '../../../../projections/declarative/CompositeKeyBuilder.js';
import type { ICompositeKeyBuilder } from '../../../../projections/declarative/ICompositeKeyBuilder.js';
import { projection } from '../../../../projections/declarative/projection.js';
import type { IProjectionBuilderFor } from '../../../../projections/declarative/IProjectionBuilderFor.js';
import { ProjectionDefinitionCompiler } from '../../../../projections/ProjectionDefinitionCompiler.js';

@eventType('CompositeKeysParentOpened')
export class Opened {
    @field(String) title: string;
    constructor(title: string) { this.title = title; }
}
@eventType('CompositeKeysItemChanged')
export class ItemChanged {
    @field(String) tenant: string;
    @field(String) code: string;
    @field(String) name: string;
    constructor(tenant: string, code: string, name: string) { this.tenant = tenant; this.code = code; this.name = name; }
}
@eventType('CompositeKeysItemRemoved')
export class ItemRemoved {
    @field(String) tenant: string;
    @field(String) code: string;
    constructor(tenant: string, code: string) { this.tenant = tenant; this.code = code; }
}
@eventType('CompositeKeysParentClosed')
export class Closed {}
export class ItemKey {
    @field(String) tenant!: string;
    @field(String) code!: string;
}
export class Item {
    @field(ItemKey) id!: ItemKey;
    @field(String) name!: string;
}
export class Model {
    @field(String) id!: string;
    @field(String) name!: string;
    @field(Array, { genericArguments: [Item] }) items!: Item[];
}
function configureKey<TEvent extends { tenant: string; code: string }>(builder: ICompositeKeyBuilder<ItemKey, TEvent>) {
    return builder.set(key => key.tenant, event => event.tenant).set(key => key.code, event => event.code);
}
/** The composite key expression the public fluent builder emits for both item events. */
export const keyExpression = configureKey(new CompositeKeyBuilder<ItemKey, ItemChanged>()).build();
@projection('composite-child-keys-fluent', Model)
class ModelProjection {
    define(builder: IProjectionBuilderFor<Model>): void {
        builder.from(Opened, from => from.set(model => model.name).to(event => event.title))
            .children<Item>(model => model.items, child => child.identifiedBy(item => item.id)
                .from(ItemChanged, from => from.usingCompositeKey<ItemKey>(key => configureKey(key))))
            .removedWith(Closed);
    }
}
export function candidateFor<TModel extends object>(name: string, model: Constructor<TModel>, projections: Constructor[], history: () => { source: string; event: object }[]) {
    const artifacts = {
        readModels: [model], projections, eventTypes: [Opened, ItemChanged, ItemRemoved, Closed],
        globalForHandlers: [], reducers: [], reactors: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: []
    };
    return {
        name, model, artifacts, history,
        compile: () => new ProjectionDefinitionCompiler(artifacts, 'test').compile(projections, projections.length ? [] : [model])
    };
}
export const sources = ['A', 'B'];
/** Creation, update, single-part key differences, exact/non-matching/repeated removal, independent roots and parent recreation. */
export function removalHistory() {
    return [
        { source: 'A', event: new Opened('first') },
        { source: 'A', event: new ItemChanged('t1', 'c1', 'one') },
        { source: 'A', event: new ItemChanged('t1', 'c2', 'code differs') },
        { source: 'A', event: new ItemChanged('t2', 'c1', 'tenant differs') },
        { source: 'A', event: new ItemChanged('t1', 'c1', 'one updated') },
        { source: 'B', event: new Opened('independent') },
        { source: 'B', event: new ItemChanged('t1', 'c1', 'other root') },
        { source: 'A', event: new ItemRemoved('t1', 'c1') },
        { source: 'A', event: new ItemRemoved('t1', 'c1') },
        { source: 'A', event: new ItemRemoved('t1', 'c9') },
        { source: 'A', event: new ItemRemoved('c2', 't1') },
        { source: 'A', event: new ItemChanged('t1', 'c1', 're-added') },
        { source: 'A', event: new Closed() },
        { source: 'A', event: new Opened('recreated') },
        { source: 'A', event: new ItemChanged('t2', 'c1', 'after recreation') },
        { source: 'B', event: new ItemRemoved('t1', 'c1') },
        { source: 'B', event: new ItemChanged('t1', 'c1', 'other root again') }
    ];
}
/** The fluent removal builder has no composite key, so the fluent lifecycle omits child removal. */
export function creationHistory() {
    return removalHistory().filter(({ event }) => !(event instanceof ItemRemoved));
}
export const fluent = candidateFor('composite-child-keys-fluent', Model, [ModelProjection], creationHistory);
