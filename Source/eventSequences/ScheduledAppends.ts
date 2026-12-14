// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventSequenceNumber } from './EventSequenceNumber.js';

/** The capability a kernel advertises when it can store and deliver scheduled appends. */
export const scheduledAppendsCapability = 'scheduled-appends';

/** The capability a kernel advertises when it commits scheduled appends together with the events of an append. */
export const appendWithSchedulesCapability = 'append-with-schedules';

/** The outcome of scheduling an append. */
export enum ScheduleAppendStatus {
    /** A new schedule, or a new revision that replaced a pending one. */
    scheduled = 'scheduled',
    /** The same content is already pending for the key; nothing changed. */
    alreadyScheduled = 'alreadyScheduled',
    /** The key is being delivered right now and cannot be replaced; try again afterwards. */
    delivering = 'delivering',
    /** The event cannot be scheduled. See {@link ScheduleAppendResult.errors}. */
    rejected = 'rejected'
}

/** The outcome of cancelling a scheduled append. */
export enum CancelScheduledAppendStatus {
    /** The pending schedule was cancelled and its event will never be appended. */
    cancelled = 'cancelled',
    /** There is no schedule for the key. */
    notFound = 'notFound',
    /** The event is already in the event sequence, so the schedule cannot be cancelled. */
    delivered = 'delivered',
    /** The schedule is being delivered right now; it is too late to cancel it. */
    delivering = 'delivering',
    /** Delivery was refused until its attempts ran out. */
    failed = 'failed',
    /** The schedule was already cancelled. */
    alreadyCancelled = 'alreadyCancelled'
}

/** The state of a scheduled append. */
export enum ScheduledAppendState {
    /** Waiting for its due time. Only a pending schedule can be replaced or cancelled. */
    pending = 'pending',
    /** The kernel is appending the event. */
    delivering = 'delivering',
    /** The event was appended. */
    delivered = 'delivered',
    /** Cancelled before it was delivered. The event was never appended. */
    cancelled = 'cancelled',
    /** Delivery was refused until its attempts ran out. Scheduling the same key again replaces it. */
    failed = 'failed'
}

/** The result of scheduling an append. */
export interface ScheduleAppendResult {
    /** The outcome. */
    readonly status: ScheduleAppendStatus;
    /** The revision now stored for the key. Zero when the append was rejected. */
    readonly revision: bigint;
    /** Why the append was rejected, when it was. */
    readonly errors: readonly string[];
    /** Whether the event will be appended when it is due: scheduled now, or already. */
    readonly isScheduled: boolean;
}

/** The result of cancelling a scheduled append. */
export interface CancelScheduledAppendResult {
    /** The outcome. */
    readonly status: CancelScheduledAppendStatus;
    /** Whether the schedule is guaranteed never to append its event: cancelled now or earlier. */
    readonly isCancelled: boolean;
}

/** The state of a scheduled append. */
export interface ScheduledAppend {
    /** The key of the schedule. */
    readonly key: string;
    /** The revision of the key. It increases each time the key is scheduled again. */
    readonly revision: bigint;
    /** The event source the event is appended to. */
    readonly eventSourceId: string;
    /** The event type, as its identifier and generation. */
    readonly eventType: string;
    /** When the event is due to be appended. */
    readonly due?: Date;
    /** The state. */
    readonly state: ScheduledAppendState;
    /** When this revision was scheduled. */
    readonly scheduledAt?: Date;
    /** The deliveries that were refused. */
    readonly attempts: number;
    /** When delivery is tried next, while it is pending. */
    readonly nextAttempt?: Date;
    /** When it was delivered, cancelled or failed. */
    readonly endedAt?: Date;
    /** The sequence number the event got, once delivered. */
    readonly sequenceNumber?: EventSequenceNumber;
    /** The most recent refusal. */
    readonly lastError?: string;
}

/** Options for scheduling an append. Routing and metadata are as for an ordinary append. */
export interface ScheduleAppendOptions {
    /** The correlation identifier. Defaults to the current one. */
    correlationId?: string;
    /** The event source type. */
    sourceType?: string;
    /** The event stream type. */
    streamType?: string;
    /** The event stream identifier. */
    streamId?: string;
    /** The subject of the event. */
    subject?: string;
    /** When the event occurred. Without it the event occurred when it was due. */
    occurred?: Date;
    /** The tags of the event. */
    tags?: ReadonlyArray<string | { readonly value: string }>;
    /** The registered event source definition the event is appended through. */
    eventSource?: string;
    /** The stream declared by the event source definition. */
    eventStream?: string;
}

/** Narrows the scheduled appends a query returns. */
export interface ScheduledAppendsQuery {
    /** Only the schedules of this event source. */
    eventSourceId?: string;
    /** Only the schedules in this state. */
    state?: ScheduledAppendState;
    /** The most schedules to return. Defaults to 100 and is at most 1000. */
    limit?: number;
}

/**
 * An event to append when it is due, committed together with the events of
 * {@link IEventSequence.appendManyWithSchedules} or not at all.
 */
export interface ScheduledEvent {
    /**
     * The key of the schedule, unique in the event sequence. A pending schedule of the same key is replaced; the same content
     * again changes nothing.
     */
    readonly key: string;
    /** When the event is appended. A time in the past is appended as soon as the kernel delivers it. */
    readonly due: Date;
    /** The event source the event is appended to. */
    readonly eventSourceId: string;
    /** The event to append. */
    readonly event: object;
    /** Optional tags of the event, combined with the static tags of its type. */
    readonly tags?: ReadonlyArray<string | { readonly value: string }>;
    /** Optional subject. Defaults to the event's subject, then the event source identifier. */
    readonly subject?: string;
    /** Optional occurrence time. Without it the event occurred when it was due. */
    readonly occurred?: Date;
    /** Optional stream type. */
    readonly eventStreamType?: string;
    /** Optional stream identifier. */
    readonly eventStreamId?: string;
    /** Optional source type. */
    readonly eventSourceType?: string;
}

/** The result of appending events together with scheduled appends. */
export interface AppendManyWithSchedulesResult {
    /** The append result of each event, in order. Not a success when the append or a schedule was refused. */
    readonly events: readonly import('./AppendResult.js').AppendResult[];
    /** What happened to each scheduled append, in order. Empty when the append was refused. */
    readonly schedules: readonly ScheduleAppendResult[];
    /**
     * Why the append was refused, when it was. Starts with `SchedulesRefused` when a schedule was refused, or
     * `SchedulesDelivering` when a key is being delivered right now; retry the latter. Nothing was appended or scheduled.
     */
    readonly errors: readonly string[];
    /** Whether the events were appended and the schedules made. */
    readonly isSuccess: boolean;
}
