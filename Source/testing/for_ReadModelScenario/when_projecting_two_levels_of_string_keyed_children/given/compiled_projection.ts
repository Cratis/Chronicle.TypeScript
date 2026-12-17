// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { eventType } from '../../../../events/eventTypeDecorator.js';
import type { IProjectionBuilderFor } from '../../../../projections/declarative/IProjectionBuilderFor.js';
import { projection } from '../../../../projections/declarative/projection.js';
import { ProjectionDefinitionCompiler } from '../../../../projections/ProjectionDefinitionCompiler.js';

@eventType('NestedChildrenOpened')
export class Opened {
    @field(String) title: string;
    constructor(title: string) { this.title = title; }
}

@eventType('NestedChildrenChildChanged')
export class ChildChanged {
    @field(String) childId: string;
    @field(String) label: string;
    constructor(childId: string, label: string) { this.childId = childId; this.label = label; }
}

@eventType('NestedChildrenLeafChanged')
export class LeafChanged {
    @field(String) childId: string;
    @field(String) leafId: string;
    @field(String) value: string;
    constructor(childId: string, leafId: string, value: string) {
        this.childId = childId;
        this.leafId = leafId;
        this.value = value;
    }
}

class Leaf {
    @field(String) leafId!: string;
    @field(String) value!: string;
}

class Child {
    @field(String) childId!: string;
    @field(String) label!: string;
    @field(Array, { genericArguments: [Leaf] }) leaves!: Leaf[];
}

export class Root {
    @field(String) id!: string;
    @field(String) title!: string;
    @field(Array, { genericArguments: [Child] }) children!: Child[];
}

export const fixtureName = 'nested-string-children-fluent';

@projection(fixtureName, Root)
class RootProjection {
    define(builder: IProjectionBuilderFor<Root>): void {
        builder.from(Opened, from => from.set(root => root.title).to(event => event.title))
            .children<Child>(root => root.children, children => children.identifiedBy(child => child.childId)
                .from(ChildChanged, from => from.usingKey(event => event.childId))
                .children<Leaf>(child => child.leaves, leaves => leaves.identifiedBy(leaf => leaf.leafId)
                    .from(LeafChanged, from => from.usingKey(event => event.leafId).usingParentKey(event => event.childId))));
    }
}

export const artifacts = {
    readModels: [Root], projections: [RootProjection], eventTypes: [Opened, ChildChanged, LeafChanged],
    globalForHandlers: [], reducers: [], reactors: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: []
};

export function compile() {
    return new ProjectionDefinitionCompiler(artifacts, 'test').compile(artifacts.projections, []);
}

export const sources = ['A', 'B'];

export function history() {
    return [
        { source: 'A', event: new Opened('First root') },
        { source: 'B', event: new Opened('Second root') },
        { source: 'A', event: new ChildChanged('shared', 'A child') },
        { source: 'B', event: new ChildChanged('shared', 'B child') },
        { source: 'A', event: new ChildChanged('sibling', 'A sibling') },
        { source: 'A', event: new LeafChanged('shared', 'leaf-1', 'A first') },
        { source: 'B', event: new LeafChanged('shared', 'leaf-1', 'B first') },
        { source: 'A', event: new LeafChanged('shared', 'leaf-2', 'A second') },
        { source: 'A', event: new LeafChanged('sibling', 'leaf-1', 'A sibling first') },
        { source: 'A', event: new LeafChanged('shared', 'leaf-1', 'A updated') },
        { source: 'B', event: new LeafChanged('shared', 'leaf-1', 'B updated') },
        { source: 'A', event: new ChildChanged('shared', 'A child updated') }
    ];
}
