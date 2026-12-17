// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AutoMap, type ProjectionDefinition } from '@cratis/chronicle.contracts';
import { describe, expect, it } from 'vitest';
import type { ChildrenDefinitionLike } from '../../../projections/modelBound/childrenAndNestedBuilder.js';
import type { FromRecord } from '../../../projections/declarative/ProjectionBuilderCore.js';
import type { JsonSchema } from '../../../schemas/JsonSchema.js';
import { autoMapped, fluent, AutoMapModel, Model } from '../../for_ReadModelScenario/when_joining_multiple_events/given/compiled_projection.js';
import type { ProjectionJoinRecord } from '../ProjectionJoinRecord.js';
import { ProjectionReadModelProcessor } from '../ProjectionReadModelProcessor.js';
import { UnsupportedProjectionOperation } from '../UnsupportedProjectionOperation.js';

type Candidate = typeof fluent | typeof autoMapped;
type Input = { definition: ProjectionDefinition; schema: JsonSchema; eventSchemas: Map<string, JsonSchema>; joins: ProjectionJoinRecord[]; from: FromRecord[] };
function create(candidate: Candidate, mutate: (input: Input) => void = () => {}) {
    const compiled = candidate.compile();
    const definition = compiled.definitions[0];
    const schema = JSON.parse(compiled.readModels[0].Schema) as JsonSchema;
    const eventSchemas = new Map([...compiled.eventSchemas.get(definition)!.values()].map(entry => [entry.eventType.Id, entry.schema]));
    mutate({ definition, schema, eventSchemas, joins: definition.Join as ProjectionJoinRecord[], from: definition.From as FromRecord[] });
    compiled.readModels[0].Schema = JSON.stringify(schema);
    return () => new ProjectionReadModelProcessor<object>(candidate === fluent ? Model : AutoMapModel, compiled, definition);
}

describe('when validating multiple root joins before replay', () => {
    it('should admit the measured explicit joins', () => {
        expect(create(fluent)).not.toThrow();
    });
    it('should admit the measured automapped joins', () => {
        expect(create(autoMapped)).not.toThrow();
    });

    it.each([1, 3])('should reject split From subscriptions with %i joins', count => {
        const construct = create(fluent, ({ definition, joins, from }) => {
            joins.splice(count);
            definition.AutoMap = AutoMap.Disabled;
            const second = structuredClone(from[0]);
            delete from[0].Value.Properties.productId;
            delete second.Value.Properties.customerId;
            from.push(second);
        });
        expect(construct).toThrow('duplicate From subscriptions');
    });

    it.each(['Week', 'true', 'True', 'false', 'False'])('should reject %s as a join source field', expression => {
        const construct = create(fluent, ({ joins, eventSchemas }) => {
            eventSchemas.get(joins[0].Key.Id)!.properties![expression] = { type: 'string' };
            joins[0].Value.Properties.customerName = expression;
        });
        expect(construct).toThrow(UnsupportedProjectionOperation);
    });

    it.each(['Week', 'true', 'True', 'false', 'False'])('should reject %s as a join target', target => {
        const construct = create(fluent, ({ joins, schema, from }) => {
            schema.properties![target] = { type: 'string' };
            from[0].Value.Properties[target] = from[0].Value.Properties[joins[0].Value.On];
            joins[0].Value.On = target;
        });
        expect(construct).toThrow(UnsupportedProjectionOperation);
        expect(construct).toThrow('joins require a direct non-identifier read-model property');
    });

    const unsupported: Array<[string, string, (input: Input) => void]> = [
        ['two joins of one event type', 'multiple join subscriptions require a kernel-backed test', ({ joins }) => { joins.push(structuredClone(joins[0])); }],
        ['two joins mapping one property', 'joins mapping the same property as Join[MultipleJoinsCustomerNamed:1]',
            ({ joins }) => { joins[1].Value.Properties = { customerName: 'city' }; }],
        ['a join mapping the target of another join', 'a join cannot map the join target of another join',
            ({ joins }) => { joins[0].Value.Properties = { productId: 'name' }; }],
        ['a join mapping its own target', 'cannot map its own join target', ({ joins }) => { joins[2].Value.Properties = { productId: 'name' }; }],
        ['a later join without a From mapping for its target', 'Join[MultipleJoinsProductNamed:1].On',
            ({ joins, schema }) => { joins[2].Value.On = 'unmapped'; schema.properties!.unmapped = { type: 'string' }; }],
        ['a later join with a custom key', 'Join[MultipleJoinsProductNamed:1].Key', ({ joins }) => { joins[2].Value.Key = 'name'; }],
        ['a later join on the identifier', 'Join[MultipleJoinsCustomerRelocated:1].On', ({ joins }) => { joins[1].Value.On = 'id'; }],
        ['a later join with a context mapping', 'Join[MultipleJoinsProductNamed:1].Properties.productName',
            ({ joins }) => { joins[2].Value.Properties.productName = '$eventContext(Occurred)'; }],
        ['a later join with arithmetic', 'joins combined with arithmetic', ({ joins }) => { joins[2].Value.Properties.productName = '$add(name)'; }],
        ['a later join with an unknown AutoMap setting', 'Join[MultipleJoinsProductNamed:1].AutoMap', ({ joins }) => { joins[2].Value.AutoMap = 99 as AutoMap; }],
        ['a later join without effective mappings', 'joins without effective property mappings', ({ joins }) => { joins[2].Value.Properties = {}; }],
        ['a later join with a numeric source', 'direct plain string event-property mappings',
            ({ eventSchemas }) => { eventSchemas.get('MultipleJoinsProductNamed')!.properties!.name.type = 'number'; }],
        ['a later join with a protected source', 'protected fields',
            ({ eventSchemas }) => { eventSchemas.get('MultipleJoinsProductNamed')!.properties!.name.security = [{ metadataType: 'EncryptedSubject', details: '' }]; }],
        ['a later join sharing its event with From', 'events shared between Join', ({ joins, from }) => { joins[2].Key = from[1].Key; }],
        ['a From mapping the property of a later join', 'From and Join mapping the same property', ({ from }) => { from[1].Value.Properties.productName = 'productId'; }],
        ['a join automapped onto the target of another join', 'a join cannot map the join target of another join', ({ eventSchemas }) => {
            eventSchemas.get('MultipleJoinsCustomerNamed')!.properties!.productId = { type: 'string' };
        }],
        ['children', 'root joins combined with children', ({ definition }) => {
            definition.Children = { items: {} as ChildrenDefinitionLike as ProjectionDefinition['Children'][string] };
        }],
        ['removedWithJoin', 'removedWithJoin require', ({ definition, joins }) => {
            definition.RemovedWithJoin = [{ Key: joins[0].Key, Value: { Key: '$eventSourceId' } }] as ProjectionDefinition['RemovedWithJoin'];
        }],
        ['an initial value for a later join target', 'an initial value for a join target', ({ definition }) => { definition.InitialModelState = '{"productId":"initial"}'; }],
        ['a non-string root member', 'plain string read-model properties', ({ schema }) => { schema.properties!.productName.type = 'integer'; }]
    ];
    for (const [name, reason, mutate] of unsupported) {
        it(`should reject ${name}`, () => {
            expect(create(fluent, mutate)).toThrow(UnsupportedProjectionOperation);
            expect(create(fluent, mutate)).toThrow(reason);
        });
    }

    it('should reject automapped joins that share a source name', () => {
        const mutate = ({ eventSchemas }: Input) => { eventSchemas.get('MultipleJoinsAutoMapProductNamed')!.properties!.customerName = { type: 'string' }; };
        expect(create(autoMapped, mutate)).toThrow(UnsupportedProjectionOperation);
        expect(create(autoMapped, mutate)).toThrow('joins mapping the same property as Join[MultipleJoinsAutoMapCustomerNamed:1]');
    });
});
