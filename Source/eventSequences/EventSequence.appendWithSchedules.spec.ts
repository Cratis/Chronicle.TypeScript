// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { ScheduleAppendStatus as WireScheduleStatus } from '@cratis/chronicle.contracts';
import type { ChronicleConnection } from '../connection/index.js';
import type { IUnitOfWorkManager } from '../transactions/IUnitOfWorkManager.js';
import { eventType } from '../events/eventTypeDecorator.js';
import { EventSequence } from './EventSequence.js';
import { EventSequenceId } from './EventSequenceId.js';
import { appendWithSchedulesCapability, ScheduleAppendStatus, scheduledAppendsCapability } from './ScheduledAppends.js';
import { ScheduledAppendsNotSupported } from './ScheduledAppendsNotSupported.js';
import { eventSource, eventStream, EventSources, type IEventSources } from '../eventSources/index.js';
import type { IClientArtifactsProvider } from '../artifacts/index.js';

class TrialGrantedWithEnd {
    constructor(readonly days: number = 0) {}
}
eventType('trial-granted-with-end')(TrialGrantedWithEnd);

class TrialExpiredWithEnd {
    constructor(readonly endsAt: string = '') {}
}
eventType('trial-expired-with-end')(TrialExpiredWithEnd);

@eventSource({ name: 'Subscription' })
@eventStream('Monthly')
@eventStream('Annual')
class SubscriptionEventSource {}

const due = new Date('2026-12-15T10:00:00.000Z');

function createEventSequence(capabilities: string[] = [scheduledAppendsCapability, appendWithSchedulesCapability], eventSources?: IEventSources) {
    const appendManyForEventSources = vi.fn().mockResolvedValue({
        Response: {
            SequenceNumbers: [7n],
            ConstraintViolations: [],
            ConcurrencyViolations: [],
            Errors: [],
            Schedules: [{ Status: WireScheduleStatus.Scheduled, Revision: 1n, Errors: [] }]
        }
    });
    const eventSequences = { appendManyForEventSources, getTailSequenceNumber: vi.fn().mockResolvedValue({ Data: { SequenceNumber: 6n } }) };
    const hasKernelCapability = vi.fn().mockImplementation(async (capability: string) => capabilities.includes(capability));
    const connection = { eventSequences, hasKernelCapability, observers: {} } as unknown as ChronicleConnection;
    const eventSequence = new EventSequence(
        EventSequenceId.eventLog, 'my-event-store', 'my-namespace', connection, {} as IUnitOfWorkManager, undefined, undefined, eventSources);
    return { eventSequence, appendManyForEventSources };
}

const granted = [{ eventSourceId: 'vessel-1', event: new TrialGrantedWithEnd(14) }];
const expiry = (key = 'trial:vessel-1') => ({ key, due, eventSourceId: 'vessel-1', event: new TrialExpiredWithEnd('2026-12-15T10:00:00.000Z') });

describe('EventSequence append with schedules', () => {
    describe('when appending events and schedules', () => {
        const { eventSequence, appendManyForEventSources } = createEventSequence();

        it('should send the events and the schedules in one request, and report each schedule', async () => {
            const result = await eventSequence.appendManyWithSchedules(granted, [expiry()]);

            expect(appendManyForEventSources).toHaveBeenCalledTimes(1);
            const request = appendManyForEventSources.mock.calls[0][0];
            expect(request.Events).toHaveLength(1);
            expect(request.Events[0].EventType.Id).toEqual('trial-granted-with-end');
            expect(request.Schedules).toHaveLength(1);
            expect(request.Schedules[0].Key).toEqual('trial:vessel-1');
            expect(request.Schedules[0].Due.Value).toEqual('2026-12-15T10:00:00.000Z');
            expect(request.Schedules[0].Event.EventSourceId).toEqual('vessel-1');
            expect(request.Schedules[0].Event.EventType.Id).toEqual('trial-expired-with-end');
            expect(request.Schedules[0].Event.Content).toContain('2026-12-15T10:00:00.000Z');
            expect(result.isSuccess).toBe(true);
            expect(result.schedules.map(schedule => schedule.status)).toEqual([ScheduleAppendStatus.scheduled]);
            expect(result.schedules.map(schedule => schedule.isScheduled)).toEqual([true]);
        });
    });

    describe('when the options carry shared routing', () => {
        const { eventSequence, appendManyForEventSources } = createEventSequence();
        const shared = { streamId: 'shared-stream', sourceType: 'shared-source', streamType: 'shared-type', subject: 'shared-subject' };
        const own = { ...expiry('own'), eventStreamId: 'own-stream', eventSourceType: 'own-source', eventStreamType: 'own-type', subject: 'own-subject' };

        it('should apply it to a schedule without its own and keep a schedule\'s own', async () => {
            await eventSequence.appendManyWithSchedules(granted, [expiry(), own], shared);

            const routing = appendManyForEventSources.mock.calls[0][0].Schedules.map(({ Event }: { Event: Record<string, string> }) =>
                [Event.EventStreamId, Event.EventSourceType, Event.EventStreamType, Event.Subject]);
            expect(routing).toEqual([
                ['shared-stream', 'shared-source', 'shared-type', 'shared-subject'],
                ['own-stream', 'own-source', 'own-type', 'own-subject']]);
        });
    });

    describe('when the options share a stream of a registered event source and a schedule names another of its streams', () => {
        it('should route the schedule to its own stream and the others to the shared one', async () => {
            const sources = new EventSources('my-event-store', {} as ChronicleConnection, { eventSources: [SubscriptionEventSource] } as unknown as IClientArtifactsProvider);
            await sources.discover();
            const { eventSequence, appendManyForEventSources } = createEventSequence(undefined, sources);

            await eventSequence.appendManyWithSchedules(granted, [expiry(), { ...expiry('annual'), eventStreamType: 'Annual' }],
                { eventSource: SubscriptionEventSource, eventStream: 'Monthly' });

            const streamTypes = appendManyForEventSources.mock.calls[0][0].Schedules.map(({ Event }: { Event: Record<string, string> }) => Event.EventStreamType);
            expect(streamTypes).toEqual(['Monthly', 'Annual']);
        });
    });

    describe.each(['', 'All'])('when the options share a stream of a registered event source and a schedule has the unspecified stream type \'%s\'', placeholder => {
        it('should route the schedule to the shared stream', async () => {
            const sources = new EventSources('my-event-store', {} as ChronicleConnection, { eventSources: [SubscriptionEventSource] } as unknown as IClientArtifactsProvider);
            await sources.discover();
            const { eventSequence, appendManyForEventSources } = createEventSequence(undefined, sources);

            await eventSequence.appendManyWithSchedules(granted, [{ ...expiry(), eventStreamType: placeholder }],
                { eventSource: SubscriptionEventSource, eventStream: 'Monthly' });

            expect(appendManyForEventSources.mock.calls[0][0].Schedules[0].Event.EventStreamType).toEqual('Monthly');
        });
    });

    describe('when a schedule is refused', () => {
        const { eventSequence, appendManyForEventSources } = createEventSequence();
        appendManyForEventSources.mockResolvedValue({
            Response: { SequenceNumbers: [], ConstraintViolations: [], ConcurrencyViolations: [], Errors: ['SchedulesRefused', 'Scheduled append: invalid'], Schedules: [] }
        });

        it('should not be a success and say why', async () => {
            const result = await eventSequence.appendManyWithSchedules(granted, [expiry()]);

            expect(result.isSuccess).toBe(false);
            expect(result.errors[0]).toEqual('SchedulesRefused');
            expect(result.schedules).toEqual([]);
        });
    });

    describe('when the kernel cannot commit them together', () => {
        const { eventSequence, appendManyForEventSources } = createEventSequence([scheduledAppendsCapability]);

        it('should refuse and send nothing', async () => {
            await expect(eventSequence.appendManyWithSchedules(granted, [expiry()])).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);
            expect(appendManyForEventSources).not.toHaveBeenCalled();
        });
    });

    describe('when the arguments are invalid', () => {
        const { eventSequence, appendManyForEventSources } = createEventSequence();

        it('should refuse an append without events', async () => {
            await expect(eventSequence.appendManyWithSchedules([], [expiry()])).rejects.toThrow('at least one event');
            expect(appendManyForEventSources).not.toHaveBeenCalled();
        });

        it('should refuse a blank key', async () => {
            await expect(eventSequence.appendManyWithSchedules(granted, [expiry('  ')])).rejects.toThrow('blank');
            expect(appendManyForEventSources).not.toHaveBeenCalled();
        });

        it('should refuse a key twice', async () => {
            await expect(eventSequence.appendManyWithSchedules(granted, [expiry(), expiry()])).rejects.toThrow('only once');
            expect(appendManyForEventSources).not.toHaveBeenCalled();
        });
    });
});
