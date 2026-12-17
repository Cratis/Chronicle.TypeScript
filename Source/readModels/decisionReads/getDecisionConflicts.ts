// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { ConcurrencyViolation } from '../../eventSequences/ConcurrencyViolation.js';
import type { DecisionConflict } from './DecisionConflict.js';
import type { IDecisionRead } from './IDecisionRead.js';

/** Maps stale guard labels to distinct decision reads. */
export function getDecisionConflicts(violations: readonly ConcurrencyViolation[], reads: readonly IDecisionRead[]): DecisionConflict[] {
    const labels = new Set(violations.map(violation => violation.eventSourceId));
    const seen = new Map<Constructor, Set<string>>();
    const conflicts: DecisionConflict[] = [];
    for (const { key, readModelType } of reads) {
        if (!labels.has(key)) continue;
        const keys = seen.get(readModelType) ?? new Set<string>();
        if (keys.has(key)) continue;
        keys.add(key);
        seen.set(readModelType, keys);
        conflicts.push({ readModelType, key });
    }
    return conflicts;
}
