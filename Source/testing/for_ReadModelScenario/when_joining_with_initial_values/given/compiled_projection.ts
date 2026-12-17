// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field, type Constructor } from '@cratis/fundamentals';
import { eventType } from '../../../../events/eventTypeDecorator.js';
import { projection } from '../../../../projections/declarative/projection.js';
import type { IProjectionBuilderFor } from '../../../../projections/declarative/IProjectionBuilderFor.js';
import { ProjectionDefinitionCompiler } from '../../../../projections/ProjectionDefinitionCompiler.js';

@eventType('InitialJoinsPlaced')
export class Placed {
    @field(String) customerId!: string;
}
@eventType('InitialJoinsCustomerNamed')
export class CustomerNamed {
    @field(String) name!: string;
}
@eventType('InitialJoinsCustomerRelocated')
export class CustomerRelocated {
    @field(String) city!: string;
}
@eventType('InitialJoinsRemoved')
export class Removed {}
export class Model {
    @field(String) id!: string;
    @field(String) customerId!: string;
    @field(String) customerName!: string;
    @field(String) customerCity!: string;
    @field(String) status!: string;
}

/** The joined customerName and the unrelated status start from initial values; the joined customerCity does not. */
@projection('joins-initial-values-fluent', Model)
export class ModelProjection {
    define(builder: IProjectionBuilderFor<Model>): void {
        builder
            .withInitialValues(() => ({ customerName: 'seed name', status: 'pending' }) as Model)
            .from(Placed, from => from.set(model => model.customerId).to(event => event.customerId))
            .join(CustomerNamed, join => join.on(model => model.customerId).set(model => model.customerName).to(event => event.name))
            .join(CustomerRelocated, join => join.on(model => model.customerId).set(model => model.customerCity).to(event => event.city))
            .removedWith(Removed);
    }
}

type SeededEvent = { source: string; event: object };
function seed<TEvent extends object>(source: string, type: Constructor<TEvent>, content: TEvent): SeededEvent {
    return { source, event: Object.assign(new type(), content) };
}
export const sources = ['A', 'B', 'C', 'customer', 'other', 'missing'];

/** Join events on both sides of root creation, removal and recreation, plus a re-keyed existing root. */
export function history(): SeededEvent[] {
    return [
        seed('customer', CustomerNamed, { name: 'prior customer' }),
        seed('A', Placed, { customerId: 'customer' }),
        seed('B', Placed, { customerId: 'other' }),
        seed('other', CustomerNamed, { name: 'other customer' }),
        seed('other', CustomerRelocated, { city: 'other city' }),
        seed('customer', CustomerRelocated, { city: 'first city' }),
        seed('customer', CustomerNamed, { name: 'updated customer' }),
        seed('A', Placed, { customerId: 'customer' }),
        seed('A', Removed, {}),
        seed('customer', CustomerNamed, { name: 'after removal' }),
        seed('A', Placed, { customerId: 'customer' }),
        seed('C', Placed, { customerId: 'missing' }),
        seed('B', Placed, { customerId: 'customer' }),
        seed('C', Placed, { customerId: 'other' })
    ];
}

export function candidateFor<TModel extends object>(name: string, model: Constructor<TModel>, projections: Constructor[]) {
    const artifacts = {
        readModels: [model], projections, eventTypes: [Placed, CustomerNamed, CustomerRelocated, Removed],
        globalForHandlers: [], reducers: [], reactors: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: []
    };
    return {
        name, model, artifacts, history,
        compile: () => new ProjectionDefinitionCompiler(artifacts, 'test').compile(projections, projections.length ? [] : [model])
    };
}
export const fluent = candidateFor('joins-initial-values-fluent', Model, [ModelProjection]);
