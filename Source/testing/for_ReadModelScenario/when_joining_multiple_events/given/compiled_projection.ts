// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field, type Constructor } from '@cratis/fundamentals';
import { eventType } from '../../../../events/eventTypeDecorator.js';
import { projection } from '../../../../projections/declarative/projection.js';
import type { IProjectionBuilderFor } from '../../../../projections/declarative/IProjectionBuilderFor.js';
import { ProjectionDefinitionCompiler } from '../../../../projections/ProjectionDefinitionCompiler.js';

@eventType('MultipleJoinsPlaced')
export class Placed {
    @field(String) customerId!: string;
    @field(String) productId!: string;
}
@eventType('MultipleJoinsProductChanged')
export class ProductChanged {
    @field(String) productId!: string;
}
@eventType('MultipleJoinsCustomerNamed')
export class CustomerNamed {
    @field(String) name!: string;
}
@eventType('MultipleJoinsCustomerRelocated')
export class CustomerRelocated {
    @field(String) city!: string;
}
@eventType('MultipleJoinsProductNamed')
export class ProductNamed {
    @field(String) name!: string;
}
@eventType('MultipleJoinsRemoved')
export class Removed {}
export class Model {
    @field(String) id!: string;
    @field(String) customerId!: string;
    @field(String) productId!: string;
    @field(String) customerName!: string;
    @field(String) customerCity!: string;
    @field(String) productName!: string;
}
@projection('joins-multiple-fluent', Model)
class ModelProjection {
    define(builder: IProjectionBuilderFor<Model>): void {
        builder
            .from(Placed, from => from
                .set(model => model.customerId).to(event => event.customerId)
                .set(model => model.productId).to(event => event.productId))
            .from(ProductChanged, from => from.set(model => model.productId).to(event => event.productId))
            .join(CustomerNamed, join => join.on(model => model.customerId).set(model => model.customerName).to(event => event.name))
            .join(CustomerRelocated, join => join.on(model => model.customerId).set(model => model.customerCity).to(event => event.city))
            .join(ProductNamed, join => join.on(model => model.productId).set(model => model.productName).to(event => event.name))
            .removedWith(Removed);
    }
}

type SeededEvent = { source: string; event: object };
function seed<TEvent extends object>(source: string, type: Constructor<TEvent>, content: TEvent): SeededEvent {
    return { source, event: Object.assign(new type(), content) };
}
export const sources = ['A', 'B', 'C', 'customer', 'product', 'other', 'shared', 'missing'];

/** Two joins on one foreign key and a third on another, with history on both sides of every root lifecycle step. */
export function history(): SeededEvent[] {
    return [
        seed('customer', CustomerNamed, { name: 'prior customer' }),
        seed('product', ProductNamed, { name: 'prior product' }),
        seed('A', Placed, { customerId: 'customer', productId: 'product' }),
        seed('customer', CustomerRelocated, { city: 'first city' }),
        seed('B', Placed, { customerId: 'customer', productId: 'other' }),
        seed('other', ProductNamed, { name: 'other product' }),
        seed('customer', CustomerNamed, { name: 'updated customer' }),
        seed('A', ProductChanged, { productId: 'other' }),
        seed('product', ProductNamed, { name: 'no longer joined' }),
        seed('shared', CustomerNamed, { name: 'shared customer' }),
        seed('shared', ProductNamed, { name: 'shared product' }),
        seed('shared', CustomerRelocated, { city: 'shared city' }),
        seed('C', Placed, { customerId: 'shared', productId: 'shared' }),
        seed('shared', ProductNamed, { name: 'shared product updated' }),
        seed('A', Removed, {}),
        seed('customer', CustomerRelocated, { city: 'after removal' }),
        seed('A', Placed, { customerId: 'customer', productId: 'product' }),
        seed('other', CustomerNamed, { name: 'a product source is not a customer' }),
        seed('B', ProductChanged, { productId: 'missing' })
    ];
}

@eventType('MultipleJoinsAutoMapPlaced')
export class AutoMapPlaced {
    @field(String) customerId!: string;
    @field(String) productId!: string;
}
@eventType('MultipleJoinsAutoMapCustomerNamed')
export class AutoMapCustomerNamed {
    @field(String) customerName!: string;
}
@eventType('MultipleJoinsAutoMapProductNamed')
export class AutoMapProductNamed {
    @field(String) productName!: string;
}
export class AutoMapModel {
    @field(String) id!: string;
    @field(String) customerId!: string;
    @field(String) productId!: string;
    @field(String) customerName!: string;
    @field(String) productName!: string;
}
@projection('joins-multiple-automap', AutoMapModel)
class AutoMapProjection {
    define(builder: IProjectionBuilderFor<AutoMapModel>): void {
        builder.from(AutoMapPlaced)
            .join(AutoMapCustomerNamed, join => join.on(model => model.customerId))
            .join(AutoMapProductNamed, join => join.on(model => model.productId));
    }
}

/** The same joins with every mapping left to AutoMap, including one source that plays both roles. */
export function autoMapHistory(): SeededEvent[] {
    return [
        seed('customer', AutoMapCustomerNamed, { customerName: 'prior customer' }),
        seed('A', AutoMapPlaced, { customerId: 'customer', productId: 'product' }),
        seed('product', AutoMapProductNamed, { productName: 'later product' }),
        seed('shared', AutoMapProductNamed, { productName: 'shared product' }),
        seed('B', AutoMapPlaced, { customerId: 'shared', productId: 'shared' }),
        seed('shared', AutoMapCustomerNamed, { customerName: 'shared customer' }),
        seed('customer', AutoMapCustomerNamed, { customerName: 'updated customer' }),
        seed('A', AutoMapPlaced, { customerId: 'shared', productId: 'product' })
    ];
}

type Replay = { eventTypes: Constructor[]; history: () => SeededEvent[] };
const explicit: Replay = { eventTypes: [Placed, ProductChanged, CustomerNamed, CustomerRelocated, ProductNamed, Removed], history };
const automapped: Replay = { eventTypes: [AutoMapPlaced, AutoMapCustomerNamed, AutoMapProductNamed], history: autoMapHistory };

export function candidateFor<TModel extends object>(name: string, model: Constructor<TModel>, projections: Constructor[], replay: Replay = explicit) {
    const artifacts = {
        readModels: [model], projections, eventTypes: replay.eventTypes,
        globalForHandlers: [], reducers: [], reactors: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: []
    };
    return {
        name, model, artifacts, history: replay.history,
        compile: () => new ProjectionDefinitionCompiler(artifacts, 'test').compile(projections, projections.length ? [] : [model])
    };
}
export const fluent = candidateFor('joins-multiple-fluent', Model, [ModelProjection]);
export const autoMapped = candidateFor('joins-multiple-automap', AutoMapModel, [AutoMapProjection], automapped);
