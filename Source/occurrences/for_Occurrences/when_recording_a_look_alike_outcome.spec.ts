// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { EffectReceiptNotValid } from '../EffectReceiptNotValid.js';
import type { EffectOutcome } from '../EffectOutcome.js';
import { a_kernel_occurrences_service, key } from './given/a_kernel_occurrences_service.js';

chai.should();

describe('when recording an outcome that only looks like one', () => {
    it('should not compile', () => {
        // @ts-expect-error Outcomes are nominal: a plain object with the same shape is not an outcome.
        const outcome: EffectOutcome = { kind: 'noEvents' };
        outcome.kind.should.equal('noEvents');
    });

    it.each([
        ['no events', { kind: 'noEvents' }],
        ['a refusal', { kind: 'refused', reasons: ['out of stock'] }]
    ])('should refuse %s without calling the kernel', async (_, lookAlike) => {
        const kernel = new a_kernel_occurrences_service();
        (await kernel.occurrences.recordEffectReceipt(key, lookAlike as unknown as EffectOutcome).catch(caught => caught))
            .should.be.instanceOf(EffectReceiptNotValid);
        kernel.calls.should.be.empty;
    });
});
