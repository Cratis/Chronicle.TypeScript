// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    OccurrenceIngressStatus,
    OccurrenceKind as ContractOccurrenceKind,
    OccurrenceState as ContractOccurrenceState,
    type OccurrenceClaimDetails,
    type OccurrenceSnapshotResponse,
    type SerializableDateTimeOffset
} from '@cratis/chronicle.contracts';
import { OccurrenceKind } from './OccurrenceKind.js';
import { OccurrenceRecordStatus } from './OccurrenceRecordStatus.js';
import type { OccurrenceSnapshot } from './OccurrenceSnapshot.js';
import { OccurrenceState } from './OccurrenceState.js';
import { TriggerNotValid } from './TriggerNotValid.js';

const recordStatuses = new Map<OccurrenceIngressStatus, OccurrenceRecordStatus>([
    [OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_Recorded, OccurrenceRecordStatus.recorded],
    [OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_AlreadyRecorded, OccurrenceRecordStatus.alreadyRecorded],
    [OccurrenceIngressStatus.OccurrenceIdConflict, OccurrenceRecordStatus.occurrenceIdConflict],
    [OccurrenceIngressStatus.OccurrencePayloadInvalid, OccurrenceRecordStatus.occurrencePayloadInvalid]
]);

const kinds = new Map<ContractOccurrenceKind, OccurrenceKind>([
    [ContractOccurrenceKind.Application, OccurrenceKind.application],
    [ContractOccurrenceKind.Schedule, OccurrenceKind.schedule],
    [ContractOccurrenceKind.Startup, OccurrenceKind.startup],
    [ContractOccurrenceKind.Shutdown, OccurrenceKind.shutdown]
]);

const states = new Map<ContractOccurrenceState, OccurrenceState>([
    [ContractOccurrenceState.Pending, OccurrenceState.pending],
    [ContractOccurrenceState.Leased, OccurrenceState.leased],
    [ContractOccurrenceState.Completed, OccurrenceState.completed],
    [ContractOccurrenceState.Quarantined, OccurrenceState.quarantined],
    [ContractOccurrenceState.Skipped, OccurrenceState.skipped]
]);

/**
 * Converts the kernel's ingress status, refusing one this client does not know.
 * @param status - The ingress status the kernel answered with.
 * @returns The client status.
 */
export function toRecordStatus(status: OccurrenceIngressStatus): OccurrenceRecordStatus {
    return known(recordStatuses, status, 'The kernel returned an unknown occurrence ingress status.');
}

/**
 * Converts a decoded occurrence snapshot. The owner, operator retry details and effect receipts are not exposed.
 * @param snapshot - The decoded snapshot.
 * @returns The client snapshot.
 */
export function toSnapshot(snapshot: OccurrenceSnapshotResponse): OccurrenceSnapshot {
    return {
        id: snapshot.Id,
        trigger: snapshot.Trigger,
        kind: known(kinds, snapshot.Kind, 'The kernel returned an unknown occurrence kind.'),
        payload: parsePayload(snapshot.Payload),
        schemaRevision: snapshot.SchemaRevision,
        recordedAt: toDate(snapshot.RecordedAt) ?? refuse('The kernel returned an occurrence without the time it was recorded.'),
        due: toDate(snapshot.Due),
        state: known(states, snapshot.State, 'The kernel returned an unknown occurrence state.'),
        attempts: snapshot.Attempts,
        epoch: snapshot.Epoch,
        leaseExpiry: toDate(snapshot.LeaseExpiry),
        lastError: snapshot.LastError === '' ? undefined : snapshot.LastError,
        nextAttempt: toDate(snapshot.NextAttempt)
    };
}

/**
 * Converts a claim into the parts of a handler's context that come from the kernel.
 * @param claim - The decoded claim.
 * @returns The claim as client values.
 */
export function toClaim(claim: OccurrenceClaimDetails) {
    return {
        id: claim.Id,
        trigger: claim.Trigger,
        kind: known(kinds, claim.Kind, 'The kernel returned an unknown occurrence kind.'),
        dueAt: toDate(claim.Due),
        recordedAt: toDate(claim.RecordedAt) ?? refuse('The kernel returned an occurrence without the time it was recorded.'),
        attempt: claim.Attempts,
        lease: { occurrenceId: claim.Id, epoch: claim.Epoch }
    };
}

function known<TContract, TClient>(values: Map<TContract, TClient>, value: TContract, refusal: string): TClient {
    return values.get(value) ?? refuse(refusal);
}

function refuse(reason: string): never {
    throw new TriggerNotValid(reason);
}

function parsePayload(payload: string): unknown {
    try {
        return JSON.parse(payload);
    } catch {
        throw new TriggerNotValid('The kernel returned an occurrence payload that is not JSON.');
    }
}

// The generated decoder yields undefined for an absent instant message; an empty value means the same.
function toDate(instant: SerializableDateTimeOffset | undefined): Date | undefined {
    if (instant === undefined || instant.Value === '') return undefined;
    return parseInstant(instant.Value) ?? refuse('The kernel returned an occurrence time that is not a valid timestamp.');
}

// The kernel serializes an ISO 8601 date and time with up to seven fractional digits and an explicit offset.
const instantFormat = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,7})?(?:Z|[+-](\d{2}):(\d{2}))$/;

// Date parsing accepts loose formats and rolls impossible dates over, so check the calendar fields first.
function parseInstant(value: string): Date | undefined {
    const parts = instantFormat.exec(value);
    if (!parts) return undefined;
    const [year, month, day, hour, minute, second] = parts.slice(1, 7).map(Number);
    const [offsetHours, offsetMinutes] = [parts[7], parts[8]].map(part => part === undefined ? 0 : Number(part));
    const calendar = new Date(Date.UTC(year, month - 1, day));
    const isCalendarDay = calendar.getUTCFullYear() === year && calendar.getUTCMonth() === month - 1 && calendar.getUTCDate() === day;
    if (!isCalendarDay || hour > 23 || minute > 59 || second > 59 || offsetHours > 23 || offsetMinutes > 59) return undefined;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
}
