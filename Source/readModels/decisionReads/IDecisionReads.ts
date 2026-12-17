// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { EventForEventSourceId } from '../../eventSequences/EventForEventSourceId.js';
import type { IEventSequence } from '../../eventSequences/IEventSequence.js';
import type { DecisionConflict } from './DecisionConflict.js';
import type { DecisionRead } from './DecisionRead.js';
import type { DecisionReadAdmission } from './DecisionReadAdmission.js';
import type { GuardedAppendResult } from './GuardedAppendResult.js';
import type { IDecisionRead } from './IDecisionRead.js';

/** Reads a projection-backed model and uses the read to guard a later append. */
export interface IDecisionReads {
    /** Checks the local definition for guard eligibility. */
    admit(type: Constructor): DecisionReadAdmission;

    /** Folds a model in a fresh session, without enrolling the guard in a unit of work. */
    getDetached<T>(type: Constructor<T>, key: string): Promise<DecisionRead<T>>;

    /** Folds a protected decision read and enrolls it in the current unit of work. */
    get<T>(type: Constructor<T>, key: string): Promise<DecisionRead<T>>;

    /** Appends events if every guard still holds. An empty batch only validates the guards. */
    appendMany(sequence: IEventSequence, events: EventForEventSourceId[], guardedBy: readonly IDecisionRead[]): Promise<GuardedAppendResult>;

    /** Finds the distinct model/key pairs affected by the kernel's concurrency violations. */
    getConflicts(result: Pick<GuardedAppendResult, 'concurrencyViolations'>, reads: readonly IDecisionRead[]): DecisionConflict[];
}
