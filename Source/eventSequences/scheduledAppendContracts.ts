// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    CancelScheduledAppendStatus as WireCancelStatus,
    ScheduleAppendStatus as WireScheduleStatus,
    ScheduledAppendState as WireState,
    ScheduledAppendStateFilter as WireStateFilter
} from '@cratis/chronicle.contracts';
import type { ScheduleAppendResult as WireScheduleAppendResult, ScheduledAppendSnapshotResponse } from '@cratis/chronicle.contracts';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import {
    CancelScheduledAppendStatus,
    ScheduleAppendStatus,
    ScheduledAppendState,
    type ScheduleAppendResult,
    type ScheduledAppend
} from './ScheduledAppends.js';

const scheduleStatuses = new Map<WireScheduleStatus, ScheduleAppendStatus>([
    [WireScheduleStatus.Scheduled, ScheduleAppendStatus.scheduled],
    [WireScheduleStatus.AlreadyScheduled, ScheduleAppendStatus.alreadyScheduled],
    [WireScheduleStatus.SCHEDULE_APPEND_STATUS_Delivering, ScheduleAppendStatus.delivering],
    [WireScheduleStatus.Rejected, ScheduleAppendStatus.rejected]
]);

const cancelStatuses = new Map<WireCancelStatus, CancelScheduledAppendStatus>([
    [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Cancelled, CancelScheduledAppendStatus.cancelled],
    [WireCancelStatus.NotFound, CancelScheduledAppendStatus.notFound],
    [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Delivered, CancelScheduledAppendStatus.delivered],
    [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Delivering, CancelScheduledAppendStatus.delivering],
    [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Failed, CancelScheduledAppendStatus.failed],
    [WireCancelStatus.AlreadyCancelled, CancelScheduledAppendStatus.alreadyCancelled]
]);

const states = new Map<WireState, ScheduledAppendState>([
    [WireState.SCHEDULED_APPEND_STATE_Pending, ScheduledAppendState.pending],
    [WireState.SCHEDULED_APPEND_STATE_Delivering, ScheduledAppendState.delivering],
    [WireState.SCHEDULED_APPEND_STATE_Delivered, ScheduledAppendState.delivered],
    [WireState.SCHEDULED_APPEND_STATE_Cancelled, ScheduledAppendState.cancelled],
    [WireState.SCHEDULED_APPEND_STATE_Failed, ScheduledAppendState.failed]
]);

const stateFilters = new Map<ScheduledAppendState | undefined, WireStateFilter>([
    [undefined, WireStateFilter.Any],
    [ScheduledAppendState.pending, WireStateFilter.SCHEDULED_APPEND_STATE_FILTER_Pending],
    [ScheduledAppendState.delivering, WireStateFilter.SCHEDULED_APPEND_STATE_FILTER_Delivering],
    [ScheduledAppendState.delivered, WireStateFilter.SCHEDULED_APPEND_STATE_FILTER_Delivered],
    [ScheduledAppendState.cancelled, WireStateFilter.SCHEDULED_APPEND_STATE_FILTER_Cancelled],
    [ScheduledAppendState.failed, WireStateFilter.SCHEDULED_APPEND_STATE_FILTER_Failed]
]);

/**
 * Converts the status of scheduling an append.
 * @param status - The wire status.
 * @returns The client status. A status this client does not know is reported as rejected.
 */
export function toScheduleAppendStatus(status: WireScheduleStatus): ScheduleAppendStatus {
    return scheduleStatuses.get(status) ?? ScheduleAppendStatus.rejected;
}

/**
 * Converts the status of cancelling a scheduled append.
 * @param status - The wire status.
 * @returns The client status. A status this client does not know is reported as not cancelled (failed).
 */
export function toCancelScheduledAppendStatus(status: WireCancelStatus): CancelScheduledAppendStatus {
    return cancelStatuses.get(status) ?? CancelScheduledAppendStatus.failed;
}

/**
 * Converts a state filter.
 * @param state - The state to narrow to, or undefined for any.
 * @returns The wire filter.
 */
export function toStateFilter(state: ScheduledAppendState | undefined): WireStateFilter {
    return stateFilters.get(state) ?? WireStateFilter.Any;
}

/**
 * Converts a scheduled append snapshot.
 * @param snapshot - The wire snapshot.
 * @returns The scheduled append.
 */
export function toScheduledAppend(snapshot: ScheduledAppendSnapshotResponse): ScheduledAppend {
    const state = states.get(snapshot.State) ?? ScheduledAppendState.pending;
    return {
        key: snapshot.Key,
        revision: snapshot.Revision,
        eventSourceId: snapshot.EventSourceId,
        eventType: snapshot.EventType,
        due: toDate(snapshot.Due?.Value),
        state,
        scheduledAt: toDate(snapshot.ScheduledAt?.Value),
        attempts: snapshot.Attempts,
        nextAttempt: toDate(snapshot.NextAttempt?.Value),
        endedAt: toDate(snapshot.EndedAt?.Value),
        // The wire carries an absent sequence number as zero; only a delivered schedule has one.
        sequenceNumber: state === ScheduledAppendState.delivered ? new EventSequenceNumber(snapshot.SequenceNumber) : undefined,
        lastError: snapshot.LastError || undefined
    };
}

function toDate(value: string | undefined): Date | undefined {
    if (!value) return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Converts what happened to a scheduled append that an append carried.
 * @param result - The wire result.
 * @returns The client result.
 */
export function toScheduleAppendResult(result: WireScheduleAppendResult): ScheduleAppendResult {
    const status = toScheduleAppendStatus(result.Status);
    return {
        status,
        revision: result.Revision,
        errors: result.Errors ?? [],
        isScheduled: status === ScheduleAppendStatus.scheduled || status === ScheduleAppendStatus.alreadyScheduled
    };
}
