// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ReadModelScenario } from '../../ReadModelScenario.js';
import { UnsupportedProjectionOperation } from '../../projections/UnsupportedProjectionOperation.js';
import { Added, artifacts, fixtureName, history, Opened, Root } from './given/compiled_projection.js';
import { oracleInput } from './given/oracle_input.js';

const fixture = JSON.parse(readFileSync(new URL(`../../projections/fixtures/${fixtureName}.json`, import.meta.url), 'utf8'));

describe('when joining on the identity of an existing child', () => {
    it('should match the kernel reads at every prefix, including backfill, fan-out and unmatched joins', async () => {
        expect(fixture).toMatchObject(oracleInput());
        const scenario = new ReadModelScenario(Root, artifacts);
        for (const [index, { source, event }] of history().entries()) {
            scenario.given.forEventSource(source).events(event);
            for (const id of ['A', 'B', 'shared', 'unknown']) {
                const actual = await scenario.instanceForEventSourceId(id);
                expect(JSON.parse(JSON.stringify(actual))).toEqual(fixture.expected[index].publicRead[id] ?? null);
            }
        }
    });

    it.each([
        ['before its parent', [new Added('shared', 'Early child'), new Opened('Late root')]],
        ['with the same identity as its parent', [new Opened('Root'), new Added('A', 'Child with root id')]]
    ] as const)('should reject a child %s', async (_, events) => {
        const scenario = new ReadModelScenario(Root, artifacts);
        scenario.given.forEventSource('A').events(...events);
        await expect(scenario.instanceForEventSourceId('A')).rejects.toThrow(UnsupportedProjectionOperation);
    });
});
