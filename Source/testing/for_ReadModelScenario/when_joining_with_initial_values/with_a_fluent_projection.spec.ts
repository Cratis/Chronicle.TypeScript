// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, it } from 'vitest';
import { fluent } from './given/compiled_projection.js';
import { assertCompilerInput, assertOracleInput, assertOracleReads } from './given/oracle_input.js';

describe('when joining with initial values through a fluent projection', () => {
    it('should retain the exact compiler input sent to the kernel oracle', () => assertOracleInput(fluent));
    it('should retain the exact compiler input behind the missing and null join values', () => assertCompilerInput(fluent, 'joins-initial-values-missing'));
    it('should match every kernel prefix and repeated public read', () => assertOracleReads(fluent));
});
