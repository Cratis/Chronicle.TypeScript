// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { ChronicleOptions } from '../ChronicleOptions.js';

chai.should();

describe.each([
    {
        option: 'defaultCallDeadline',
        invalidValues: [0, -1, 0.5, 2_147_483_648, NaN, '1000', -Infinity],
        errorType: RangeError
    },
    {
        option: 'connectTimeout',
        invalidValues: [0, -1, 0.5, 4_294_967_296, NaN, '1000', Infinity],
        errorType: TypeError
    }
] as const)('when validating $option', ({ option, invalidValues, errorType }) => {
    it.each(invalidValues)('should reject %s', value => {
        // JavaScript callers aren't constrained by the option's TypeScript type.
        (() => ChronicleOptions.development({ [option]: value as number })).should.throw(errorType);
    });
});

describe('when disabling the default call deadline', () => {
    it('should accept positive infinity', () =>
        ChronicleOptions.development({ defaultCallDeadline: Infinity }).defaultCallDeadline.should.equal(Infinity));
});
