// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { readFileSync } from 'node:fs';
import { JsonSerializer } from '@cratis/fundamentals';
import { chai, type Assertion } from 'vitest';
import { getEventTypeMetadata } from '../../../../events/eventTypeDecorator.js';
import { ReadModelScenario } from '../../../ReadModelScenario.js';
import { sources, type candidateFor } from './compiled_projection.js';

chai.should();
function should(value: unknown): Assertion { return (value as { should: Assertion }).should; }
type Candidate = ReturnType<typeof candidateFor<object>>;
function fixtureFor(name: string) {
    return JSON.parse(readFileSync(new URL(`../../../projections/fixtures/${name}.json`, import.meta.url), 'utf8'));
}

/** Asserts that a fixture's definition, read-model schema and event schemas are the unchanged public compiler output. */
export function assertCompilerInput(candidate: Candidate, name: string) {
    const fixture = fixtureFor(name);
    const compiled = candidate.compile();
    const { LastUpdated, ...wire } = compiled.definitions[0];
    should(LastUpdated).deep.equal(fixture.compilerLastUpdated);
    should(JSON.parse(JSON.stringify({ ...wire, NoAutoMapProperties: Object.hasOwn(wire, 'NoAutoMapProperties') ? wire.NoAutoMapProperties : [] }))).deep.equal(fixture.wireDefinition);
    should({ schema: JSON.parse(compiled.readModels[0].Schema) }).deep.equal(fixture.readModel);
    const schemas = [...compiled.eventSchemas.get(compiled.definitions[0])!.values()].map(entry => {
        should(entry.eventType.Tombstone).be.false;
        const { Tombstone: _falseFlag, ...eventType } = entry.eventType;
        return { ...entry, eventType };
    });
    should(schemas).deep.equal(fixture.eventSchemas);
}

export function assertOracleInput(candidate: Candidate) {
    assertCompilerInput(candidate, candidate.name);
    const fixture = fixtureFor(candidate.name);
    const events = candidate.history();
    should(events.length).equal(fixture.events.length);
    events.forEach(({ source, event }, index) => {
        const type = getEventTypeMetadata(event.constructor)!.eventType;
        should(fixture.events[index]).deep.equal({
            context: {
                eventType: { Id: type.id.value, Generation: type.generation.value }, eventSourceId: source,
                sequenceNumber: String(index), occurred: '2025-01-01T00:00:00Z'
            },
            content: JSON.parse(JsonSerializer.serialize(event))
        });
    });
}

export async function assertOracleReads(candidate: Candidate) {
    const fixture = fixtureFor(candidate.name);
    const scenario = new ReadModelScenario(candidate.model, candidate.artifacts);
    const events = candidate.history();
    should(fixture.expected.length).equal(events.length);
    for (const [index, { source, event }] of events.entries()) {
        scenario.given.forEventSource(source).events(event);
        for (const id of sources) {
            const expected = fixture.expected[index].publicRead[id] ?? null;
            should([JSON.parse(JSON.stringify(await scenario.instanceForEventSourceId(id)))]).deep.equal([expected]);
            should([JSON.parse(JSON.stringify(await scenario.instanceForEventSourceId(id)))]).deep.equal([expected]);
        }
    }
}
