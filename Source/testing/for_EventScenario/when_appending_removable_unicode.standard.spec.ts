// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { readFileSync } from 'node:fs';
import { field } from '@cratis/fundamentals';
import { chai, describe, it } from 'vitest';
import { constraint } from '../../events/constraints/constraint.js';
import type { IConstraintBuilder } from '../../events/constraints/IConstraintBuilder.js';
import { eventType } from '../../events/eventTypeDecorator.js';
import { EventScenario, UnsupportedEventSequenceOperation } from '../index.js';

chai.should();

@eventType('OracleDomainText')
class Text {
    @field(String) key = '';
}

@eventType('OracleCompositeName')
class Name {
    @field(String) first = '';
    @field(String) last = '';
}

@eventType('OracleDomainCleared')
class Cleared {}

type History = { sequence: string; source: string; sourceType: string; streamType: string; streamId: string; type: string; content: object; hash: string };
type Outcome = { success: boolean; sequences: string[]; violations: { id: string; message: string; details: object }[]; history: History[]; next: string };
type Fixture = {
    isolatedConstraintOperations: { label: string; events: { source: string; type: 'string' | 'name' | 'cleared'; value?: string; values?: object }[] }[];
    expected: { outcomes: Outcome[] };
};

function scenarioFor(shape: 'single' | 'pair', folded: boolean): EventScenario {
    @constraint('OracleUnicodeLifecycle')
    class UniqueName {
        define(builder: IConstraintBuilder) {
            builder.unique(key => {
                if (shape === 'pair') key.on(Name, event => event.last, event => event.first);
                else key.on(Text, event => event.key);
                key.removedWith(Cleared).withMessage('Taken: {PropertyName}={PropertyValue}');
                if (folded) key.ignoreCasing();
            });
        }
    }
    return new EventScenario({ artifacts: { eventTypes: [shape === 'pair' ? Name : Text, Cleared], constraints: [UniqueName] } });
}

function historyOf(scenario: EventScenario) {
    return scenario.appendedEvents.map(event => ({ source: event.context.eventSourceId, sequence: event.context.sequenceNumber.toString(),
        sourceType: event.context.eventSourceType, streamType: event.context.eventStreamType, streamId: event.context.eventStreamId,
        type: event.eventType.id.value, content: event.content, hash: event.context.hash }));
}

describe('when appending removable Unicode keys', () => {
    for (const shape of ['single', 'pair'] as const) {
        for (const mode of ['exact', 'folded'] as const) {
            it(`should match the kernel claim, collision, release and re-claim outcomes for ${shape} ${mode} keys`, async () => {
                const fixture = JSON.parse(readFileSync(new URL(`../fixtures/constraints-unicode-${shape}-${mode}.json`, import.meta.url), 'utf8')) as Fixture;
                const scenario = scenarioFor(shape, mode === 'folded');
                for (const [index, operation] of fixture.isolatedConstraintOperations.entries()) {
                    const [entry] = operation.events;
                    const event = entry.type === 'cleared' ? new Cleared() : entry.type === 'name' ? Object.assign(new Name(), entry.values)
                        : Object.assign(new Text(), { key: entry.value });
                    const result = await scenario.append(entry.source, event);
                    const expected = fixture.expected.outcomes[index];
                    const actual = { success: result.isSuccess, sequence: result.sequenceNumber.value.toString(),
                        violations: result.constraintViolations.map(item => ({ id: item.constraintId, message: item.message, details: item.details })),
                        history: historyOf(scenario), next: (await scenario.eventSequence.getNextSequenceNumber()).value.toString() };
                    actual.should.deep.equal({ success: expected.success, sequence: expected.success ? expected.sequences[0] : '0',
                        violations: expected.violations, history: expected.history, next: expected.next }, operation.label);
                }
            });
        }
    }

    for (const [mode, first, last] of [['exact', '字-x', 'Ä'], ['folded', 'x', 'Ä-字'], ['folded', 'Å', 'x']] as const) {
        it(`should reject unsupported ${mode} components ${first} and ${last} without storing the event`, async () => {
            const scenario = scenarioFor('pair', mode === 'folded');
            const error = await scenario.append('A', Object.assign(new Name(), { first, last })).then(() => undefined, error => error);
            (error as Error).should.be.instanceOf(UnsupportedEventSequenceOperation);
            historyOf(scenario).should.deep.equal([]);
        });
    }
});
