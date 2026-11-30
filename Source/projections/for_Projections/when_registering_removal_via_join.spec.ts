// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ProjectionDefinition } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it, vi } from 'vitest';
import { eventType } from '../../events/eventTypeDecorator.js';
import type { ChronicleLogEntry } from '../../logging/ChronicleLogEntry.js';
import { ChronicleLogLevel } from '../../logging/ChronicleLogLevel.js';
import { fromEvent } from '../modelBound/fromEvent.js';
import { removedWithJoin } from '../modelBound/removedWithJoin.js';
import type { Projections } from '../Projections.js';
import { Added, defineRuntime, RuntimeModel, runtime_registration } from './given/runtime_registration.fixture.js';

chai.should();

@eventType('group-removed')
class GroupRemoved {}

@eventType('group-archived')
class GroupArchived {}

@fromEvent(Added)
@removedWithJoin(GroupRemoved)
@removedWithJoin(GroupArchived)
class ModelWithRootRemoval {}

class ModelWithChildren {
    children: RuntimeModel[] = [];
}

function registrationWithLogging() {
    const log = vi.fn<(entry: ChronicleLogEntry) => void>();
    const context = runtime_registration({ log });
    return {
        ...context,
        warnings: () => log.mock.calls.map(([entry]) => entry).filter(entry => entry.level === ChronicleLogLevel.Warn)
    };
}

describe.each([
    {
        style: 'fluent',
        projectionId: 'fluent-root-removal',
        register: (projections: Projections) => projections.registerFor(RuntimeModel, builder => {
            defineRuntime(builder);
            builder.removedWithJoin(GroupRemoved).removedWithJoin(GroupArchived);
        }, 'fluent-root-removal')
    },
    {
        style: 'model-bound',
        projectionId: 'ModelWithRootRemoval',
        register: (projections: Projections) => projections.registerModelBound(ModelWithRootRemoval)
    }
])('when registering a $style projection with removal via join at its root', ({ register, projectionId }) => {
    let context: ReturnType<typeof registrationWithLogging>;

    beforeEach(async () => {
        context = registrationWithLogging();
        await register(context.projections);
    });

    it('should warn with the projection and event type ids without preventing registration', () => {
        const warnings = context.warnings();
        warnings.length.should.equal(1);
        warnings[0].attributes.should.include({ projectionId });
        (warnings[0].attributes.eventTypeIds as string[]).should.have.members(['group-removed', 'group-archived']);
        context.registerProjection.mock.calls.length.should.equal(1);
    });
});

describe('when registering a projection with removal via join only in a children collection', () => {
    let context: ReturnType<typeof registrationWithLogging>;

    beforeEach(async () => {
        context = registrationWithLogging();
        await context.projections.registerFor(ModelWithChildren, builder => builder.from(Added)
            .children(model => model.children, children => children.removedWithJoin(GroupRemoved)));
    });

    it('should register the child removal without warning', () => {
        const definition = context.registerProjection.mock.calls[0][0].Projections[0] as ProjectionDefinition;
        definition.Children.children.RemovedWithJoin.map(entry => entry.Key?.Id).should.deep.equal(['group-removed']);
        context.warnings().length.should.equal(0);
    });
});
