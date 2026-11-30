// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, it } from 'vitest';
import { autoMapped, fluent } from './given/compiled_projection.js';
import { assertOracleInput, assertOracleReads } from './given/oracle_input.js';

describe('when joining multiple events through a fluent projection', () => {
    it('should retain the exact compiler input sent to the kernel oracle', () => assertOracleInput(fluent));
    it('should match every kernel prefix and repeated public read', () => assertOracleReads(fluent));
    it('should retain the exact automapped compiler input sent to the kernel oracle', () => assertOracleInput(autoMapped));
    it('should match every kernel prefix and repeated public read when automapping', () => assertOracleReads(autoMapped));
});
