// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { ChronicleConnection } from '../../connection/ChronicleConnection.js';
import type { ConcurrencyScope } from '../../eventSequences/ConcurrencyScope.js';
import type { EventSequence } from '../../eventSequences/EventSequence.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../../eventSequences/EventSequenceNumber.js';
import type { EventType } from '../../events/EventType.js';
import { DecisionRead } from './DecisionRead.js';
import { DecisionReadTargetMismatch } from './DecisionReadTargetMismatch.js';
import type { IDecisionRead } from './IDecisionRead.js';
import { UnprotectedDecisionRead } from './UnprotectedDecisionRead.js';

type DecisionTarget = { eventStore: string; namespace: string };
export type DecisionScope = ConcurrencyScope & { eventTypes: EventType[] };
type Origin = { connection: ChronicleConnection; transportGeneration: number };
type Guard = { scope: DecisionScope } & Origin;
const guards = new WeakMap<IDecisionRead, Guard>();

class ProtectedDecisionRead<T> extends DecisionRead<T> {
    constructor(type: Constructor<T>, key: string, instance: T | null, target: DecisionTarget) {
        super(type, key, instance, target);
    }
}

/** Creates a read with an internal guard bound to the connection and transport it was read through. */
export function protectDecisionRead<T>(type: Constructor<T>, model: { key: string; instance: T | null }, target: DecisionTarget,
    scope: DecisionScope, origin: Origin): DecisionRead<T> {
    const read = new ProtectedDecisionRead(type, model.key, model.instance, target);
    guards.set(read, { scope, ...origin });
    return read;
}

/** Checks authenticity and target before building one scope per guarded key. */
export function collectDecisionReadScopes(reads: readonly IDecisionRead[], sequence: EventSequence): Map<string, ConcurrencyScope> {
    const scopes = new Map<string, DecisionScope>();
    for (const read of reads) {
        const scope = getDecisionReadScope(read, sequence);
        const existing = scopes.get(read.key);
        scopes.set(read.key, existing ? mergeDecisionReadScopes(existing, scope) : scope);
    }
    return scopes;
}

/**
 * Checks every guard against the target event log and returns the transport generation they were all read through.
 * The append must still be sent on that generation; it is checked again where the append RPC selects its client.
 */
export function getDecisionReadsTransportGeneration(reads: readonly IDecisionRead[], sequence: EventSequence): number {
    if (reads.length === 0) throw new Error('At least one decision read is required.');
    for (const read of reads) getDecisionReadScope(read, sequence);
    return guards.get(reads[0])!.transportGeneration;
}

/** Copies the guard of an authentic protected read after checking that it was read from the target event log. */
export function getDecisionReadScope(read: IDecisionRead, sequence: EventSequence): DecisionScope {
    const guard = guards.get(read);
    if (!guard) throw new UnprotectedDecisionRead();
    if (!matchesTarget(read, guard, sequence)) throw new DecisionReadTargetMismatch();
    return { ...guard.scope, eventTypes: [...guard.scope.eventTypes] };
}

// Equal store and namespace names on another connection may be another kernel, so the connection must match as well.
// A reconnect re-resolves and reselects the server, which may belong to another deployment, so the read must also come
// from the current transport; a read made before a reconnect is refused and has to be read again.
function matchesTarget(read: IDecisionRead, guard: Guard, sequence: EventSequence): boolean {
    return read.eventSequenceId === EventSequenceId.eventLog.value && sequence.id.value === EventSequenceId.eventLog.value
        && sequence.matchesTarget(read.eventStore, read.namespace) && sequence.usesConnection(guard.connection)
        && guard.connection.transportGeneration === guard.transportGeneration;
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
