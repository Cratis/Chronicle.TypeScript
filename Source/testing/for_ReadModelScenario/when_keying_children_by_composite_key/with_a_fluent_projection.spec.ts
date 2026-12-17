// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { ReadModelScenario } from '../../ReadModelScenario.js';
import { UnsupportedProjectionOperation } from '../../projections/UnsupportedProjectionOperation.js';
import { fluent, ItemChanged, Opened } from './given/compiled_projection.js';
import { assertOracleInput, assertOracleReads } from './given/oracle_input.js';

describe('when keying fluent children by a composite key', () => {
    it('should retain the exact compiler input sent to the kernel oracle', () => assertOracleInput(fluent));
    it('should match every kernel prefix and repeated public read', () => assertOracleReads(fluent));

    it.each([
        { label: 'a child before its parent', events: [new ItemChanged('t1', 'c1', 'one')] },
        { label: 'a dashed Guid string as a key part', events: [new Opened('first'), new ItemChanged('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'c1', 'one')] }
    ])('should reject $label', async ({ events }) => {
        const scenario = new ReadModelScenario(fluent.model, fluent.artifacts);
        scenario.given.forEventSource('A').events(...events);
        await expect(scenario.instanceForEventSourceId('A')).rejects.toBeInstanceOf(UnsupportedProjectionOperation);
    });
});
