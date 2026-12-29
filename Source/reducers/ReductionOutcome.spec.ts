// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { ReductionOutcome } from './ReductionOutcome.js';

describe('ReductionOutcome.recordState', () => {
    it('rejects a Set with its full dotted path', () => {
        const outcome = new ReductionOutcome();
        expect(() => outcome.recordState({ a: { tags: new Set(['x']) } }, 1n)).toThrow(/property 'a\.tags'.*Set/);
        expect(outcome.lastSuccessfullyObservedEvent).not.toBe(1n);
    });

    it('rejects a Map nested in an array with its indexed path', () => {
        const outcome = new ReductionOutcome();
        expect(() => outcome.recordState({ rows: [new Map()] }, 1n)).toThrow(/property 'rows\[0\]'.*Map/);
    });

    it('accepts a class whose toJSON hides an internal Map', () => {
        class Hidden {
            private readonly entries = new Map([['k', 1]]);
            toJSON() { return Object.fromEntries(this.entries); }
        }
        const outcome = new ReductionOutcome();
        outcome.recordState({ hidden: new Hidden() }, 2n);
        expect(outcome.readModelState).toBe('{"hidden":{"k":1}}');
        expect(outcome.lastSuccessfullyObservedEvent).toBe(2n);
    });
});
