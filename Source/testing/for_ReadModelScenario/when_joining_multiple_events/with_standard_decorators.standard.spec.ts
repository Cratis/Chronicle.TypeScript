// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, it } from 'vitest';
import { fromEvent } from '../../../projections/modelBound/fromEvent.js';
import { setFrom } from '../../../projections/modelBound/setFrom.js';
import { join } from '../../../projections/modelBound/join.js';
import { removedWith } from '../../../projections/modelBound/removedWith.js';
import { Placed, ProductChanged, CustomerNamed, CustomerRelocated, ProductNamed, Removed, candidateFor } from './given/compiled_projection.js';
import { assertOracleInput, assertOracleReads } from './given/oracle_input.js';

@fromEvent(Placed)
@fromEvent(ProductChanged)
@removedWith(Removed)
class Model {
    @field(String) id!: string;
    @field(String) @setFrom(Placed, 'customerId') customerId!: string;
    @field(String) @setFrom(Placed, 'productId') @setFrom(ProductChanged, 'productId') productId!: string;
    @field(String) @join(CustomerNamed, 'customerId', 'name') customerName!: string;
    @field(String) @join(CustomerRelocated, 'customerId', 'city') customerCity!: string;
    @field(String) @join(ProductNamed, 'productId', 'name') productName!: string;
}
export const standard = candidateFor('joins-multiple-standard', Model, []);

describe('when joining multiple events through standard decorators', () => {
    it('should retain the exact compiler input sent to the kernel oracle', () => assertOracleInput(standard));
    it('should match every kernel prefix and repeated public read', () => assertOracleReads(standard));
});
