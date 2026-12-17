// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { describe, it } from 'vitest';
import { childrenFrom } from '../../../projections/modelBound/childrenFrom.js';
import { setFrom } from '../../../projections/modelBound/setFrom.js';
import { removedWith } from '../../../projections/modelBound/removedWith.js';
import { Opened, ItemChanged, ItemRemoved, Closed, ItemKey, candidateFor, keyExpression, removalHistory } from './given/compiled_projection.js';
import { assertOracleInput, assertOracleReads } from './given/oracle_input.js';

@removedWith(ItemRemoved, keyExpression)
class Item {
    @field(ItemKey) id!: ItemKey;
    @field(String) name!: string;
}
@removedWith(Closed)
class Model {
    @field(String) id!: string;
    @field(String) @setFrom(Opened, 'title') name!: string;
    @field(Array, { genericArguments: [Item] }) @childrenFrom(ItemChanged, { key: keyExpression, identifiedBy: 'id' }) items!: Item[];
}
const candidate = candidateFor('composite-child-keys-standard', Model, [], removalHistory);

describe('when keying standard-decorator children by a composite key', () => {
    it('should retain the exact compiler input sent to the kernel oracle', () => assertOracleInput(candidate));
    it('should match every kernel prefix and repeated public read', () => assertOracleReads(candidate));
});
