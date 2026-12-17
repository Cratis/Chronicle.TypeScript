// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid, type Constructor } from '@cratis/fundamentals';
import { ensureQuerySuccess } from '../../connection/callResults.js';
import type { ChronicleConnection } from '../../connection/ChronicleConnection.js';
import { EventSequenceId } from '../../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../../eventSequences/EventSequenceNumber.js';
import { createLogger } from '../../logging/createLogger.js';
import { deserializeReadModel } from '../deserializeReadModel.js';
import { DecisionReadRefusalReason } from './DecisionReadRefusalReason.js';
import { DecisionReadRefused } from './DecisionReadRefused.js';

function isActual(sequenceNumber: bigint): boolean {
    // BeforeFirst, Max and Unavailable are the three reserved sequence numbers.
    return sequenceNumber < EventSequenceNumber.beforeFirst.value;
}

type FoldTarget = { EventStore: string; Namespace: string; ReadModelIdentifier: string; ReadModelKey: string };
type Tails = { boundary: bigint; probe: bigint };

/** Folds in a fresh session with a pre-fold log boundary and a matching-event completeness probe. */
export async function foldDecisionRead<T>(connection: ChronicleConnection, target: FoldTarget, type: Constructor<T>,
    eventTypeIds: string): Promise<{ boundary: bigint; instance: T | null }> {
    const { EventStore, Namespace, ReadModelKey } = target;
    const log = { EventStore, Namespace, EventSequenceId: EventSequenceId.eventLog.value };
    for (let attempt = 1; attempt <= 3; attempt++) {
        const { boundary, probe } = await readTails(connection, log, ReadModelKey, eventTypeIds);
        if (boundary === undefined || probe === undefined) break;
        const result = await foldAndReleaseSession(connection, { ...target, ...log, SessionId: Guid.create().toString() });
        const last = result.LastHandledEventSequenceNumber;
        if (isActual(probe) && (!isActual(last) || last < probe)) continue;
        // After three attempts, accept a complete fold without moving the boundary forward.
        if (attempt < 3 && isAheadOfBoundary(last, boundary)) continue;
        return { boundary: normalizeBoundary(boundary), instance: instanceOf(type, last, result.ReadModel) };
    }
    throw new DecisionReadRefused(DecisionReadRefusalReason.FoldIncomplete, type);
}

async function readTails(connection: ChronicleConnection, log: Parameters<ChronicleConnection['eventSequences']['tailSequenceNumber']>[0],
    key: string, eventTypeIds: string): Promise<Partial<Tails>> {
    const [boundary, probe] = await Promise.all([
        connection.eventSequences.tailSequenceNumber(log),
        connection.eventSequences.tailSequenceNumber({ ...log, EventSourceId: key, EventTypeIds: eventTypeIds })
    ]);
    return {
        boundary: ensureQuerySuccess('get decision read boundary', boundary)?.SequenceNumber,
        probe: ensureQuerySuccess('get decision read probe', probe)?.SequenceNumber
    };
}

function isAheadOfBoundary(last: bigint, boundary: bigint): boolean {
    return isActual(last) && (!isActual(boundary) || last > boundary);
}

function normalizeBoundary(boundary: bigint): bigint {
    return boundary === EventSequenceNumber.unset.value ? EventSequenceNumber.beforeFirst.value : boundary;
}

function instanceOf<T>(type: Constructor<T>, last: bigint, json: string): T | null {
    if (!isActual(last) || !json || json.trim() === 'null') return null;
    return deserializeReadModel(type, json);
}

async function foldAndReleaseSession(connection: ChronicleConnection, request: Parameters<ChronicleConnection['readModels']['getInstanceByKey']>[0]) {
    try {
        return await connection.readModels.getInstanceByKey(request);
    } finally {
        void dehydrate(connection, request);
    }
}

async function dehydrate(connection: ChronicleConnection, request: Parameters<ChronicleConnection['readModels']['dehydrateSession']>[0]): Promise<void> {
    try {
        await connection.readModels.dehydrateSession(request);
    } catch (error) {
        createLogger('@cratis/chronicle/decisionReads', connection.logger).warn('Could not dehydrate a decision read session.', { error });
    }
}
