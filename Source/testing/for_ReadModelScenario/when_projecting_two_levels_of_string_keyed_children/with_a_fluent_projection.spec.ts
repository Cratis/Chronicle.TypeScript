// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ReadModelScenario } from '../../ReadModelScenario.js';
import { UnsupportedProjectionOperation } from '../../projections/UnsupportedProjectionOperation.js';
import { artifacts, ChildChanged, fixtureName, history, LeafChanged, Opened, Root, sources } from './given/compiled_projection.js';
import { oracleInput } from './given/oracle_input.js';

type OracleFixture = ReturnType<typeof oracleInput> & { expected: { publicRead: Record<string, unknown> }[] };
const fixture = JSON.parse(readFileSync(new URL(`../../projections/fixtures/${fixtureName}.json`, import.meta.url), 'utf8')) as OracleFixture;

function publicRow(row: Root | undefined | null): unknown {
    return row == null ? null : JSON.parse(JSON.stringify(row));
}

describe('when projecting two levels of string-keyed children', () => {
    it('should retain the exact compiler input sent to the kernel oracle', () => {
        const { compilerLastUpdated, wireDefinition, readModel, eventSchemas, events } = fixture;
        expect(oracleInput()).toEqual({ compilerLastUpdated, wireDefinition, readModel, eventSchemas, events });
    });

    it.each([
        { missing: 'root', events: [new ChildChanged('shared', 'B child')] },
        { missing: 'owning child', events: [new Opened('Second root'), new LeafChanged('shared', 'leaf-1', 'B first')] }
    ])('should refuse to project a nested hierarchy with a missing $missing', async ({ events }) => {
        const scenario = new ReadModelScenario(Root, artifacts);
        scenario.given.forEventSource('A').events(new Opened('First root'), new ChildChanged('shared', 'A child'));
        scenario.given.forEventSource('B').events(...events);
        await expect(scenario.instanceForEventSourceId('B')).rejects.toBeInstanceOf(UnsupportedProjectionOperation);
    });

    it('should match both roots at every kernel prefix and on repeated reads', async () => {
        const scenario = new ReadModelScenario(Root, artifacts);
        const events = history();
        expect(fixture.expected).toHaveLength(events.length);
        for (const [index, { source, event }] of events.entries()) {
            scenario.given.forEventSource(source).events(event);
            for (const id of sources) {
                const expected = fixture.expected[index].publicRead[id] ?? null;
                expect(publicRow(await scenario.instanceForEventSourceId(id))).toEqual(expected);
                expect(publicRow(await scenario.instanceForEventSourceId(id))).toEqual(expected);
            }
        }
    });
});
