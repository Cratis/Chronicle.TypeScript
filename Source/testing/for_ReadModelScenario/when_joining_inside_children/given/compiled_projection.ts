// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { eventType } from '../../../../events/eventTypeDecorator.js';
import { ProjectionDefinitionCompiler } from '../../../../projections/ProjectionDefinitionCompiler.js';
import type { IProjectionBuilderFor } from '../../../../projections/declarative/IProjectionBuilderFor.js';
import { projection } from '../../../../projections/declarative/projection.js';

@eventType('ChildJoinOpened')
export class Opened {
    @field(String) title: string;
    constructor(title: string) { this.title = title; }
}

@eventType('ChildJoinAdded')
export class Added {
    @field(String) childId: string;
    @field(String) label: string;
    constructor(childId: string, label: string) {
        this.childId = childId;
        this.label = label;
    }
}

@eventType('ChildJoinNamed')
export class Named {
    @field(String) name: string;
    constructor(name: string) { this.name = name; }
}

class Child {
    @field(String) childId!: string;
    @field(String) label!: string;
    @field(String) name!: string;
}

export class Root {
    @field(String) id!: string;
    @field(String) title!: string;
    @field(Array, { genericArguments: [Child] }) children!: Child[];
}

export const fixtureName = 'join-inside-children-fluent';

@projection(fixtureName, Root)
class RootProjection {
    define(builder: IProjectionBuilderFor<Root>): void {
        builder.from(Opened, from => from.set(root => root.title).to(event => event.title))
            .children<Child>(root => root.children, children => children.identifiedBy(child => child.childId)
                .from(Added, from => from.usingKey(event => event.childId))
                .join(Named, join => join.on(child => child.childId).set(child => child.name).to(event => event.name)));
    }
}

export const artifacts = {
    readModels: [Root], projections: [RootProjection], eventTypes: [Opened, Added, Named],
    globalForHandlers: [], reducers: [], reactors: [], seeders: [], constraints: [], webhooks: [], eventTypeMigrations: []
};

export function compile() {
    return new ProjectionDefinitionCompiler(artifacts, 'test').compile(artifacts.projections, []);
}

export function history() {
    return [
        { source: 'A', event: new Opened('First root') },
        { source: 'shared', event: new Named('Before children') },
        { source: 'A', event: new Added('shared', 'A child') },
        { source: 'A', event: new Added('sibling', 'A sibling') },
        { source: 'shared', event: new Named('One matching root') },
        { source: 'B', event: new Opened('Second root') },
        { source: 'B', event: new Added('shared', 'B child') },
        { source: 'shared', event: new Named('Two matching roots') },
        { source: 'unknown', event: new Named('No matching child') }
    ];
}
