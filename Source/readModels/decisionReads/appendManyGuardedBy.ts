// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventForEventSourceId } from '../../eventSequences/EventForEventSourceId.js';
import { EventSequence } from '../../eventSequences/EventSequence.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import type { IEventSequence } from '../../eventSequences/IEventSequence.js';
import { collectDecisionReadScopes, getDecisionReadsTransportGeneration } from './decisionReadScopes.js';
import { DecisionReadTargetMismatch } from './DecisionReadTargetMismatch.js';
import { getDecisionConflicts } from './getDecisionConflicts.js';
import type { GuardedAppendResult } from './GuardedAppendResult.js';
import type { IDecisionRead } from './IDecisionRead.js';

/** Appends events in one request if every decision read still holds. An empty batch only validates the guards. */
export async function appendManyGuardedBy(sequence: IEventSequence, events: EventForEventSourceId[],
    guardedBy: readonly IDecisionRead[]): Promise<GuardedAppendResult> {
    if (sequence.id.value !== EventSequenceId.eventLog.value) throw new DecisionReadTargetMismatch();
    if (guardedBy.length === 0) throw new Error('At least one decision read is required.');
    if (!(sequence instanceof EventSequence)) throw new DecisionReadTargetMismatch();
    const scopes = collectDecisionReadScopes(guardedBy, sequence);
    const transportGeneration = getDecisionReadsTransportGeneration(guardedBy, sequence);

    const result = await sequence.appendManyGuarded(events, scopes, undefined, [], transportGeneration);
    return { ...result, conflicts: getDecisionConflicts(result.concurrencyViolations, guardedBy) };
}
