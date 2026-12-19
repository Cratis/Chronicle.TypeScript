// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it, vi } from 'vitest';
import { UniqueConstraintMode as WireUniqueConstraintMode } from '@cratis/chronicle.contracts';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import { eventType } from '../../eventTypeDecorator.js';
import { constraint } from '../constraint.js';
import { Constraints, compileConstraints } from '../Constraints.js';
import type { IConstraint } from '../IConstraint.js';
import type { IConstraintBuilder } from '../IConstraintBuilder.js';
import { unique } from '../unique.js';
import { removeConstraint } from '../removeConstraint.js';
import { UniqueConstraintMode } from '../UniqueConstraintMode.js';
import { PropertyDoesNotExistOnEventType } from '../PropertyDoesNotExistOnEventType.js';

chai.should();

class TagAdded { tag = ''; label = ''; }
class TagRemoved { tag = ''; }
class TagsCleared {}
for (const [type, id] of [
    [TagAdded, 'retention-tag-added'], [TagRemoved, 'retention-tag-removed'], [TagsCleared, 'retention-tags-cleared']
] as const) eventType(id)(type);
unique({ name: 'Tags', mode: UniqueConstraintMode.PerValue })(TagAdded.prototype, 'tag');
removeConstraint('Tags', 'tag')(TagRemoved);
removeConstraint('Tags')(TagsCleared);

class FluentTags implements IConstraint {
    define(builder: IConstraintBuilder): void {
        builder.unique(tags => tags
            .withName('Tags')
            .on(TagAdded, event => event.tag)
            .withMode(UniqueConstraintMode.PerValue)
            .removedWith(TagRemoved, event => event.tag)
            .removedWith(TagsCleared));
    }
}
constraint('Tags')(FluentTags);

class DefaultTags implements IConstraint {
    define(builder: IConstraintBuilder): void {
        builder.unique(tags => tags.withName('Tags').on(TagAdded, event => event.tag).removedWith(TagsCleared));
    }
}
constraint('DefaultTags')(DefaultTags);

class RedeclaredRemoval implements IConstraint {
    define(builder: IConstraintBuilder): void {
        builder.unique(tags => tags.withName('Tags').on(TagAdded, event => event.tag)
            .withMode(UniqueConstraintMode.PerValue)
            .removedWith(TagRemoved, event => event.tag)
            .removedWith(TagRemoved));
    }
}
constraint('RedeclaredRemoval')(RedeclaredRemoval);

async function register(types: Function[], constraintTypes: (new () => IConstraint)[] = []) {
    const send = vi.fn().mockResolvedValue({});
    const connection = { constraints: { register: send } } as unknown as ChronicleConnection;
    const artifacts = { eventTypes: types, constraints: constraintTypes } as IClientArtifactsProvider;
    await new Constraints('store', connection, artifacts).register();
    return send.mock.calls[0][0].Constraints;
}

describe('when registering a per-value unique constraint', () => {
    it('should register the mode and the removal event that names the released value', async () => {
        const [registered] = await register([], [FluentTags]);
        registered.Definition.Value0.Mode.should.equal(WireUniqueConstraintMode.PerValue);
        registered.Definition.Value0.RemovalEventDefinitions.should.deep.equal([
            { EventTypeId: 'retention-tag-removed', Properties: ['tag'] }
        ]);
        registered.RemovedWith.should.deep.equal(['retention-tag-removed', 'retention-tags-cleared']);
    });

    it('should register the same definition from decorators', async () => {
        const decorated = (await register([TagAdded, TagRemoved, TagsCleared]))[0];
        const fluent = (await register([], [FluentTags]))[0];
        decorated.should.deep.equal(fluent);
    });

    it('should let a later declaration without properties release every value of the event source', async () => {
        const [registered] = await register([], [RedeclaredRemoval]);
        registered.Definition.Value0.RemovalEventDefinitions.should.deep.equal([]);
        registered.RemovedWith.should.deep.equal(['retention-tag-removed']);
    });
});

describe('when registering a unique constraint without a mode', () => {
    it('should register one value per event source and no value-naming removals', async () => {
        const [registered] = await register([], [DefaultTags]);
        registered.Definition.Value0.Mode.should.equal(WireUniqueConstraintMode.PerEventSource);
        registered.Definition.Value0.RemovalEventDefinitions.should.deep.equal([]);
    });
});

describe('when unique properties sharing a name declare different modes', () => {
    class LabelAdded { label = ''; }
    class LabelRenamed { label = ''; }
    eventType('retention-label-added')(LabelAdded);
    eventType('retention-label-renamed')(LabelRenamed);
    unique({ name: 'Labels', mode: UniqueConstraintMode.PerValue })(LabelAdded.prototype, 'label');
    unique('Labels')(LabelRenamed.prototype, 'label');

    it('should refuse the conflicting retention modes', () => {
        (() => compileConstraints({ eventTypes: [LabelAdded, LabelRenamed], constraints: [] }))
            .should.throw("Unique constraint 'Labels' declares conflicting retention modes.");
    });
});

describe('when a removal event names properties for a unique event type constraint', () => {
    class Enrolled {}
    class Withdrawn { reason = ''; }
    eventType('retention-enrolled')(Enrolled);
    eventType('retention-withdrawn')(Withdrawn);
    unique('Enrollment')(Enrolled);
    removeConstraint('Enrollment', 'reason')(Withdrawn);

    it('should refuse the removal properties', () => {
        (() => compileConstraints({ eventTypes: [Enrolled, Withdrawn], constraints: [] }))
            .should.throw("names removal properties for 'Enrollment'");
    });
});

describe('when a later removal declaration names another value', () => {
    class Renamed implements IConstraint {
        define(builder: IConstraintBuilder): void {
            builder.unique(tags => tags.withName('Tags').on(TagAdded, event => event.tag)
                .withMode(UniqueConstraintMode.PerValue)
                .removedWith(TagAdded, event => event.tag)
                .removedWith(TagRemoved, event => event.tag)
                .removedWith(TagAdded, event => event.label));
        }
    }
    constraint('RenamedRemoval')(Renamed);

    it('should keep one value-naming declaration per removal event', async () => {
        const [registered] = await register([], [Renamed]);
        registered.Definition.Value0.RemovalEventDefinitions.should.deep.equal([
            { EventTypeId: 'retention-tag-removed', Properties: ['tag'] },
            { EventTypeId: 'retention-tag-added', Properties: ['label'] }
        ]);
    });
});

describe('when a removal names a property its event does not declare', () => {
    class Misspelled implements IConstraint {
        define(builder: IConstraintBuilder): void {
            builder.unique(tags => tags.withName('Tags').on(TagAdded, event => event.tag)
                .withMode(UniqueConstraintMode.PerValue)
                .removedWith(TagRemoved, event => (event as unknown as { tga: string }).tga));
        }
    }
    constraint('MisspelledRemoval')(Misspelled);

    class LabelAdded { label = ''; }
    class LabelDropped { label = ''; }
    eventType('retention-misspelled-label-added')(LabelAdded);
    eventType('retention-misspelled-label-dropped')(LabelDropped);
    unique({ name: 'MisspelledLabels', mode: UniqueConstraintMode.PerValue })(LabelAdded.prototype, 'label');
    removeConstraint('MisspelledLabels', 'lable')(LabelDropped);

    it('should refuse the fluent declaration', () => {
        (() => compileConstraints({ eventTypes: [], constraints: [Misspelled] })).should.throw(PropertyDoesNotExistOnEventType);
    });

    it('should refuse the decorator', () => {
        (() => compileConstraints({ eventTypes: [LabelAdded, LabelDropped], constraints: [] })).should.throw(PropertyDoesNotExistOnEventType);
    });
});

describe('when a removal path goes below a scalar or names an inherited key', () => {
    const declare = (name: string, path: (event: TagRemoved) => unknown) => {
        class Declared implements IConstraint {
            define(builder: IConstraintBuilder): void {
                builder.unique(tags => tags.withName('Tags').on(TagAdded, event => event.tag)
                    .withMode(UniqueConstraintMode.PerValue)
                    .removedWith(TagRemoved, path as (event: TagRemoved) => string));
            }
        }
        constraint(name)(Declared);
        return Declared;
    };
    const cases: [string, new () => IConstraint][] = [
        ['below a scalar', declare('BelowScalarRemoval', event => (event.tag as unknown as { length: number }).length)],
        ['an inherited key', declare('InheritedKeyRemoval', event => (event as unknown as { constructor: unknown }).constructor)],
        ['an inherited key of an event without declared properties', (() => {
            class EmptyRemoval implements IConstraint {
                define(builder: IConstraintBuilder): void {
                    builder.unique(tags => tags.withName('Tags').on(TagAdded, event => event.tag)
                        .withMode(UniqueConstraintMode.PerValue)
                        .removedWith(TagsCleared, event => (event as unknown as { constructor: string }).constructor));
                }
            }
            constraint('EmptyInheritedKeyRemoval')(EmptyRemoval);
            return EmptyRemoval;
        })()]
    ];

    for (const [reason, declared] of cases) {
        it(`should refuse a path ${reason}`, () => {
            (() => compileConstraints({ eventTypes: [], constraints: [declared] })).should.throw(PropertyDoesNotExistOnEventType);
        });
    }
});
