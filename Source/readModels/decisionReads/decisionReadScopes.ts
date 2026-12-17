// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { ConcurrencyScope } from '../../eventSequences/ConcurrencyScope.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../../eventSequences/EventSequenceNumber.js';
import type { EventType } from '../../events/EventType.js';
import { DecisionRead } from './DecisionRead.js';
import { DecisionReadTargetMismatch } from './DecisionReadTargetMismatch.js';
import type { IDecisionRead } from './IDecisionRead.js';
import { UnprotectedDecisionRead } from './UnprotectedDecisionRead.js';

type DecisionTarget = { eventStore: string; namespace: string };
export type DecisionScope = ConcurrencyScope & { eventTypes: EventType[] };
const guards = new WeakMap<IDecisionRead, DecisionScope>();

class ProtectedDecisionRead<T> extends DecisionRead<T> {
    constructor(type: Constructor<T>, key: string, instance: T | null, target: DecisionTarget) {
        super(type, key, instance, target);
    }
}

/** Creates a read with an internal guard. */
export function protectDecisionRead<T>(type: Constructor<T>, model: { key: string; instance: T | null }, target: DecisionTarget,
    scope: DecisionScope): DecisionRead<T> {
    const read = new ProtectedDecisionRead(type, model.key, model.instance, target);
    guards.set(read, scope);
    return read;
}

/** Checks authenticity and target before building one scope per guarded key. */
export function collectDecisionReadScopes(reads: readonly IDecisionRead[], eventStore: string, namespace: string): Map<string, ConcurrencyScope> {
    const scopes = new Map<string, DecisionScope>();
    for (const read of reads) {
        const scope = getDecisionReadScope(read, eventStore, namespace);
        const existing = scopes.get(read.key);
        scopes.set(read.key, existing ? mergeDecisionReadScopes(existing, scope) : scope);
    }
    return scopes;
}

/** Copies the guard of an authentic protected read after checking its target. */
export function getDecisionReadScope(read: IDecisionRead, eventStore: string, namespace: string): DecisionScope {
    const guard = guards.get(read);
    if (!guard) throw new UnprotectedDecisionRead();
    if (!matchesTarget(read, eventStore, namespace)) throw new DecisionReadTargetMismatch();
    return { ...guard, eventTypes: [...guard.eventTypes] };
}

function matchesTarget(read: IDecisionRead, eventStore: string, namespace: string): boolean {
    return read.eventStore === eventStore && read.namespace === namespace && read.eventSequenceId === EventSequenceId.eventLog.value;
}

export function mergeDecisionReadScopes(first: DecisionScope, second: DecisionScope): DecisionScope {
    const beforeFirst = EventSequenceNumber.beforeFirst.value;
    const a = first.sequenceNumber;
    const b = second.sequenceNumber;
    const sequenceNumber = a === beforeFirst || b === beforeFirst ? beforeFirst : a < b ? a : b;
    const types = new Map<string, EventType>();
    for (const type of [...first.eventTypes, ...second.eventTypes]) {
        if (!types.has(type.id.value)) types.set(type.id.value, type);
    }
    return { ...first, sequenceNumber, eventTypes: Array.from(types.values()) };
}
