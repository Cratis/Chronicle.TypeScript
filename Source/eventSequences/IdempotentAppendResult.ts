// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { AppendOutcome } from './AppendOutcome.js';
import type { AppendResult } from './AppendResult.js';
import type { IdempotencyKeyConflict } from './IdempotencyKeyConflict.js';

/** The result of an append with a caller-supplied idempotency key. */
export interface IdempotentAppendResult extends AppendResult {
    /** The event's settlement. Only meaningful when the append succeeded. */
    readonly outcome: AppendOutcome;

    /** The key conflicts for the entire operation, shared by all results in a rejected batch. */
    readonly idempotencyConflicts: ReadonlyArray<IdempotencyKeyConflict>;

    /** Whether the append was refused because at least one key conflicted. */
    readonly hasIdempotencyConflicts: boolean;

    /** Whether the key already identified this event, so this call did not write it again. */
    readonly wasAlreadyAppended: boolean;
}
