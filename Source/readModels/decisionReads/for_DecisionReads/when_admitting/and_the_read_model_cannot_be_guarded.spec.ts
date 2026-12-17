// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it, vi } from 'vitest';
import type { ProjectionDefinition } from '@cratis/chronicle.contracts';
import { field, type Constructor } from '@cratis/fundamentals';
import { reducer } from '../../../../reducers/reducer.js';
import { DecisionReadRefusalReason as Reason, type DecisionReadAdmission } from '../../index.js';
import { Account, decisionReadsContext } from '../given/decision_reads.fixture.js';

chai.should();

@reducer('decision-read-account-reducer', undefined, Account)
class AccountReducer {}

class NumericKey { @field(Number) id = 0; }
class MissingKey { @field(String) name = ''; }

const projectionCases: [string, Reason, (definition: ProjectionDefinition) => ProjectionDefinition[]][] = [
    ['no projection', Reason.AmbiguousProjection, () => []],
    ['two projections', Reason.AmbiguousProjection, definition => [definition, { ...definition, Identifier: 'second' }]],
    ['another sequence', Reason.NotEventLog, definition => [{ ...definition, EventSequenceId: 'custom' }]],
    ['a join', Reason.Join, definition => [{ ...definition, Join: [{ Key: undefined, Value: undefined }] }]],
    ['removal by join', Reason.Join, definition => [{ ...definition, RemovedWithJoin: [{ Key: undefined, Value: undefined }] }]],
    ['children', Reason.Hierarchy, definition => [{ ...definition, Children: { children: {} as ProjectionDefinition['Children'][string] } }]],
    ['a nested object', Reason.Hierarchy, definition => [{ ...definition, Nested: { nested: {} as ProjectionDefinition['Nested'][string] } }]],
    ['an open event list', Reason.OpenEndedEventTypes, definition => [{ ...definition, SubscribesToAllEvents: true }]],
    ['derivatives', Reason.Derivatives, definition => [{ ...definition, FromEvery: [{} as ProjectionDefinition['FromEvery'][number]] }]],
    ['event property routing', Reason.FromEventProperty, definition => [{ ...definition, FromEventProperty: {} as NonNullable<ProjectionDefinition['FromEventProperty']> }]],
    ['a custom key', Reason.NotEventSourceKeyed, definition => [{ ...definition, All: { ...definition.All!, Key: 'otherId' } }]],
    ['a custom parent key', Reason.NotEventSourceKeyed, definition => [{
        ...definition, From: definition.From.map(entry => ({ ...entry, Value: { ...entry.Value!, ParentKey: 'otherId' } }))
    }]],
    ['no event types', Reason.NoEventTypes, definition => [{ ...definition, From: [] }]],
    ['an event type id with a comma', Reason.UnsupportedEventTypeId, definition => [{
        ...definition, From: definition.From.map(entry => ({ ...entry, Key: { ...entry.Key!, Id: 'one,two' } }))
    }]]
];

describe.each(projectionCases)('when admitting a model with %s', (_, reason, definitions) => {
    let admission: DecisionReadAdmission;
    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        const definition = context.definitions.get('Account')!;
        vi.spyOn(context.projections, 'getDefinitionsForReadModel').mockReturnValue(definitions(definition));
        admission = context.reader().admit(Account);
    });
    it('should refuse the guard', () => admission.should.deep.equal({ isAdmitted: false, reason }));
});

describe.each<[string, Constructor, Reason]>([
    ['a reducer', Account, Reason.Reducer],
    ['a numeric key', NumericKey, Reason.KeyConversion],
    ['a missing key', MissingKey, Reason.KeyConversion]
])('when admitting a model with %s', (_, type, reason) => {
    let admission: DecisionReadAdmission;
    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        if (type === Account) context.artifacts.reducers.push(AccountReducer);
        else vi.spyOn(context.projections, 'getDefinitionsForReadModel').mockReturnValue([{ ...context.definitions.get('Account')!, ReadModel: type.name }]);
        admission = context.reader().admit(type);
    });
    it('should refuse the guard', () => admission.should.deep.equal({ isAdmitted: false, reason }));
});

describe('when registering an eligible projection after an initial refusal', () => {
    let admission: DecisionReadAdmission;
    beforeEach(async () => {
        const context = decisionReadsContext();
        const reads = context.reader();
        reads.admit(Account);
        await context.projections.register();
        admission = reads.admit(Account);
    });
    it('should admit the read', () => admission.should.deep.equal({ isAdmitted: true }));
});
