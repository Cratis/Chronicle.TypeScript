// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import {
    CancelScheduledAppendStatus as WireCancelStatus,
    ScheduleAppendStatus as WireScheduleStatus,
    ScheduledAppendState as WireState,
    ScheduledAppendStateFilter as WireStateFilter
} from '@cratis/chronicle.contracts';
import type { ChronicleConnection } from '../connection/index.js';
import type { IUnitOfWorkManager } from '../transactions/IUnitOfWorkManager.js';
import { eventType } from '../events/eventTypeDecorator.js';
import { EventSequence } from './EventSequence.js';
import { EventSequenceId } from './EventSequenceId.js';
import {
    CancelScheduledAppendStatus,
    ScheduleAppendStatus,
    ScheduledAppendState,
    scheduledAppendsCapability
} from './ScheduledAppends.js';
import { ScheduledAppendsNotSupported } from './ScheduledAppendsNotSupported.js';

class TrialEndedForSchedule {
    constructor(readonly endsAt: string = '') {}
}
eventType('trial-ended-for-schedule')(TrialEndedForSchedule);

const due = new Date('2026-12-15T10:00:00.000Z');

function createEventSequence(supported = true) {
    const eventSequences = {
        scheduleAppend: vi.fn().mockResolvedValue({ Response: { Status: WireScheduleStatus.Scheduled, Revision: 1n, Errors: [] } }),
        cancelScheduledAppend: vi.fn().mockResolvedValue({ Response: { Status: WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Cancelled } }),
        getScheduledAppend: vi.fn().mockResolvedValue({ Data: undefined }),
        getScheduledAppends: vi.fn().mockResolvedValue({ Data: [] })
    };
    const hasKernelCapability = vi.fn().mockImplementation(async (capability: string) => supported && capability === scheduledAppendsCapability);
    const connection = { eventSequences, hasKernelCapability, observers: {} } as unknown as ChronicleConnection;
    const eventSequence = new EventSequence(
        EventSequenceId.eventLog, 'my-event-store', 'my-namespace', connection, {} as IUnitOfWorkManager);
    return { eventSequence, ...eventSequences };
}

function snapshot(overrides: object = {}) {
    return {
        EventSequenceId: 'event-log',
        Key: 'trial:vessel-1',
        Revision: 2n,
        EventSourceId: 'vessel-1',
        EventType: 'trial-ended-for-schedule+1',
        Due: { Value: '2026-12-15T10:00:00.000Z' },
        State: WireState.SCHEDULED_APPEND_STATE_Delivered,
        ScheduledAt: { Value: '2026-12-01T10:00:00.000Z' },
        Attempts: 1,
        NextAttempt: undefined,
        EndedAt: { Value: '2026-12-15T10:00:01.000Z' },
        SequenceNumber: 42n,
        LastError: '',
        ...overrides
    };
}

describe('EventSequence scheduled appends', () => {
    describe('when scheduling an append', () => {
        const { eventSequence, scheduleAppend } = createEventSequence();
        const occurred = new Date('2026-12-01T09:00:00.000Z');

        it('should send the key, the due time, the event source, the event and the options', async () => {
            const result = await eventSequence.scheduleAppend('trial:vessel-1', due, 'vessel-1', new TrialEndedForSchedule('later'), { tags: ['a'], occurred });

            const request = scheduleAppend.mock.calls[0][0];
            expect(request.EventStore).toEqual('my-event-store');
            expect(request.Namespace).toEqual('my-namespace');
            expect(request.EventSequenceId).toEqual(EventSequenceId.eventLog.value);
            expect(request.Key).toEqual('trial:vessel-1');
            expect(request.Due).toEqual({ Value: due.toISOString() });
            expect(request.EventSourceId).toEqual('vessel-1');
            expect(request.EventType.Id).toEqual('trial-ended-for-schedule');
            expect(JSON.parse(request.Content)).toEqual({ endsAt: 'later' });
            expect(request.Tags).toEqual(['a']);
            expect(request.Occurred).toEqual({ Value: occurred.toISOString() });
            expect(result.status).toBe(ScheduleAppendStatus.scheduled);
            expect(result.revision).toEqual(1n);
            expect(result.isScheduled).toBe(true);
        });
    });

    describe('when the kernel reports each outcome of scheduling', () => {
        it.each([
            [WireScheduleStatus.AlreadyScheduled, ScheduleAppendStatus.alreadyScheduled, true],
            [WireScheduleStatus.SCHEDULE_APPEND_STATUS_Delivering, ScheduleAppendStatus.delivering, false],
            [WireScheduleStatus.Rejected, ScheduleAppendStatus.rejected, false]
        ])('should report %s as %s', async (wire, status, scheduled) => {
            const { eventSequence, scheduleAppend } = createEventSequence();
            scheduleAppend.mockResolvedValue({ Response: { Status: wire, Revision: 0n, Errors: ['not registered'] } });

            const result = await eventSequence.scheduleAppend('k', due, 's', new TrialEndedForSchedule());

            expect(result.status).toBe(status);
            expect(result.isScheduled).toBe(scheduled);
            expect(result.errors).toEqual(['not registered']);
        });
    });

    describe('when the kernel does not advertise the capability', () => {
        const { eventSequence, scheduleAppend, cancelScheduledAppend, getScheduledAppend, getScheduledAppends } = createEventSequence(false);

        it('should refuse every call and send nothing', async () => {
            await expect(eventSequence.scheduleAppend('k', due, 's', new TrialEndedForSchedule())).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);
            await expect(eventSequence.cancelScheduledAppend('k')).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);
            await expect(eventSequence.getScheduledAppend('k')).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);
            await expect(eventSequence.getScheduledAppends()).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);

            expect(scheduleAppend).not.toHaveBeenCalled();
            expect(cancelScheduledAppend).not.toHaveBeenCalled();
            expect(getScheduledAppend).not.toHaveBeenCalled();
            expect(getScheduledAppends).not.toHaveBeenCalled();
        });
    });

    describe('when the key is blank', () => {
        const { eventSequence, scheduleAppend } = createEventSequence();

        it('should refuse it and send nothing', async () => {
            await expect(eventSequence.scheduleAppend('  ', due, 's', new TrialEndedForSchedule())).rejects.toThrow(/key/);
            expect(scheduleAppend).not.toHaveBeenCalled();
        });
    });

    describe('when cancelling a scheduled append', () => {
        it.each([
            [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Cancelled, CancelScheduledAppendStatus.cancelled, true],
            [WireCancelStatus.NotFound, CancelScheduledAppendStatus.notFound, false],
            [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Delivered, CancelScheduledAppendStatus.delivered, false],
            [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Delivering, CancelScheduledAppendStatus.delivering, false],
            [WireCancelStatus.CANCEL_SCHEDULED_APPEND_STATUS_Failed, CancelScheduledAppendStatus.failed, false],
            [WireCancelStatus.AlreadyCancelled, CancelScheduledAppendStatus.alreadyCancelled, true]
        ])('should report %s as %s', async (wire, status, cancelled) => {
            const { eventSequence, cancelScheduledAppend } = createEventSequence();
            cancelScheduledAppend.mockResolvedValue({ Response: { Status: wire } });

            const result = await eventSequence.cancelScheduledAppend('trial:vessel-1');

            const request = cancelScheduledAppend.mock.calls[0][0];
            expect(request.Key).toEqual('trial:vessel-1');
            expect(request.EventSequenceId).toEqual(EventSequenceId.eventLog.value);
            expect(result.status).toBe(status);
            expect(result.isCancelled).toBe(cancelled);
        });
    });

    describe('when getting a scheduled append', () => {
        it('should convert a delivered schedule', async () => {
            const { eventSequence, getScheduledAppend } = createEventSequence();
            getScheduledAppend.mockResolvedValue({ Data: snapshot() });

            const schedule = await eventSequence.getScheduledAppend('trial:vessel-1');

            expect(schedule?.key).toEqual('trial:vessel-1');
            expect(schedule?.revision).toEqual(2n);
            expect(schedule?.state).toBe(ScheduledAppendState.delivered);
            expect(schedule?.due).toEqual(new Date('2026-12-15T10:00:00.000Z'));
            expect(schedule?.endedAt).toEqual(new Date('2026-12-15T10:00:01.000Z'));
            expect(schedule?.sequenceNumber?.value).toEqual(42n);
            expect(schedule?.nextAttempt).toBeUndefined();
            expect(schedule?.lastError).toBeUndefined();
        });

        it('should return undefined for a key without a schedule', async () => {
            const { eventSequence } = createEventSequence();

            expect(await eventSequence.getScheduledAppend('unknown')).toBeUndefined();
        });

        it('should give a schedule that was not delivered no sequence number', async () => {
            const { eventSequence, getScheduledAppend } = createEventSequence();
            getScheduledAppend.mockResolvedValue({ Data: snapshot({ State: WireState.SCHEDULED_APPEND_STATE_Pending, SequenceNumber: 0n, LastError: 'refused' }) });

            const schedule = await eventSequence.getScheduledAppend('k');

            expect(schedule?.state).toBe(ScheduledAppendState.pending);
            expect(schedule?.sequenceNumber).toBeUndefined();
            expect(schedule?.lastError).toEqual('refused');
        });
    });

    describe('when getting scheduled appends', () => {
        it('should narrow by event source, state and limit, and by nothing when no query is given', async () => {
            const { eventSequence, getScheduledAppends } = createEventSequence();
            getScheduledAppends.mockResolvedValue({ Data: [snapshot({ Key: 'a', State: WireState.SCHEDULED_APPEND_STATE_Pending })] });

            const schedules = await eventSequence.getScheduledAppends({ eventSourceId: 'vessel-1', state: ScheduledAppendState.failed, limit: 5 });
            await eventSequence.getScheduledAppends();

            expect(schedules.map(schedule => schedule.key)).toEqual(['a']);
            const [narrowed, everything] = getScheduledAppends.mock.calls.map(call => call[0]);
            expect(narrowed.EventSourceId).toEqual('vessel-1');
            expect(narrowed.State).toBe(WireStateFilter.SCHEDULED_APPEND_STATE_FILTER_Failed);
            expect(narrowed.Limit).toEqual(5);
            expect(everything.EventSourceId).toEqual('');
            expect(everything.State).toBe(WireStateFilter.Any);
            expect(everything.Limit).toEqual(0);
        });
    });
});
