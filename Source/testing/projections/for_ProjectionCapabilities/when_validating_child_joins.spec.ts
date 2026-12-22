// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import type { ChildrenDefinitionLike } from '../../../projections/modelBound/childrenAndNestedBuilder.js';
import type { JsonSchema } from '../../../schemas/JsonSchema.js';
import { compile, Root } from '../../for_ReadModelScenario/when_joining_inside_children/given/compiled_projection.js';
import type { ProjectionJoinRecord } from '../ProjectionJoinRecord.js';
import { ProjectionReadModelProcessor } from '../ProjectionReadModelProcessor.js';
import { UnsupportedProjectionOperation } from '../UnsupportedProjectionOperation.js';

type Input = { child: ChildrenDefinitionLike; join: ProjectionJoinRecord; items: JsonSchema };

describe('when a child join is outside the measured shape', () => {
    const variants: Array<[string, (input: Input) => void]> = [
        ['another join', ({ child, join }) => { child.Join.push(structuredClone(join)); }],
        ['removedWithJoin', ({ child, join }) => { child.RemovedWithJoin.push(structuredClone(join)); }],
        ['an accumulator', ({ join }) => { join.Value.Properties.name = '$add(name)'; }],
        ['a nested join', ({ child }) => { child.Children.nested = structuredClone(child); }],
        ['a composite join key', ({ join }) => { join.Value.Key = '$composite(first=first,second=second)'; }],
        ['a join on a non-identity property', ({ join }) => { join.Value.On = 'label'; }],
        ['a non-string field', ({ items }) => { items.properties!.name.type = 'integer'; }]
    ];
    it.each(variants)('should reject %s before replay', (_, mutate) => {
        const compiled = compile();
        const definition = compiled.definitions[0];
        const child = definition.Children.children as ChildrenDefinitionLike;
        const join = child.Join[0] as ProjectionJoinRecord;
        const schema = JSON.parse(compiled.readModels[0].Schema) as JsonSchema;
        mutate({ child, join, items: schema.properties!.children.items! });
        compiled.readModels[0].Schema = JSON.stringify(schema);

        expect(() => new ProjectionReadModelProcessor(Root, compiled, definition)).toThrow(UnsupportedProjectionOperation);
        expect(() => new ProjectionReadModelProcessor(Root, compiled, definition)).toThrow('Children.children.Join');
    });
});
