// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EffectKey } from '../EffectKey.js';

chai.should();

describe('when identifying an effect', () => {
    // The identity the kernel stores; the .NET client derives the same value from the same occurrence and name.
    it.each([
        ['occurrence-1', 'reserve-stock', 'effect:6CE990759AADF8BC193826E1E321BD17A0D7CAE560E2F737722C504C296A9105'],
        ['occ-ø', '🚀', 'effect:03493DD8C2B234F0F432C7BB525D18BF4B407CB8AD283F0D7292162D42B6DA34']
    ])('should derive the stored identity of %s and %s', (occurrence, name, expected) =>
        new EffectKey(occurrence, name, { occurrenceId: occurrence, epoch: 0n }).value.should.equal(expected));

    it('should be the same effect across lease epochs', () =>
        new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: 1n })
            .equals(new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: 7n })).should.be.true);

    it('should be another effect for another name', () =>
        new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: 1n })
            .equals(new EffectKey('occurrence-1', 'ship-order', { occurrenceId: 'occurrence-1', epoch: 1n })).should.be.false);
});
