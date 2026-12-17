// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { AppendResult } from '../../eventSequences/AppendResult.js';
import type { ConcurrencyViolation } from '../../eventSequences/ConcurrencyViolation.js';
import type { DecisionConflict } from './DecisionConflict.js';

/** Batch outcome, including conflicts even when there were no events to append. */
export interface GuardedAppendResult {
    readonly results: AppendResult[];
    readonly concurrencyViolations: ConcurrencyViolation[];
    readonly conflicts: DecisionConflict[];
    readonly isSuccess: boolean;
}
