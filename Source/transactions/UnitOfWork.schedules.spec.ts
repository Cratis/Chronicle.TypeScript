// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { Guid } from '@cratis/fundamentals';
import type { AppendResult } from '../eventSequences/AppendResult.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { EventSequenceNumber } from '../eventSequences/EventSequenceNumber.js';
import type { IEventSequence } from '../eventSequences/IEventSequence.js';
import type { IEventStore } from '../IEventStore.js';
import { appendWithSchedulesCapability } from '../eventSequences/ScheduledAppends.js';
import { ScheduledAppendsNotSupported } from '../eventSequences/ScheduledAppendsNotSupported.js';
import { NamedTag } from '../events/index.js';
import { UnitOfWork } from './UnitOfWork.js';

const result = (): AppendResult => ({ sequenceNumber: EventSequenceNumber.first, constraintViolations: [], errors: [], isSuccess: true, waitForCompletion: vi.fn() });

function createUnitOfWork(capabilities: string[] = [appendWithSchedulesCapability]) {
    const appendMany = vi.fn().mockResolvedValue([result()]);
    const appendManyWithSchedules = vi.fn().mockResolvedValue({ events: [result()], schedules: [], errors: [], isSuccess: true });
    const eventSequence = { appendMany, appendManyWithSchedules } as unknown as IEventSequence;
    const eventStore = { getEventSequence: vi.fn().mockReturnValue(eventSequence) } as unknown as IEventStore;
    const hasKernelCapability = async (capability: string) => capabilities.includes(capability);
    return { unitOfWork: new UnitOfWork(Guid.create(), vi.fn(), eventStore, { hasKernelCapability }), appendMany, appendManyWithSchedules };
}

class TrialGranted {
    constructor(readonly days: number = 0) {}
}

class TrialExpired {
    constructor(readonly endsAt: string = '') {}
}

const due = new Date('2026-12-15T10:00:00.000Z');
const expiry = (endsAt: string, key = 'trial:vessel-1') => ({ key, due, eventSourceId: 'vessel-1', event: new TrialExpired(endsAt) });

describe('UnitOfWork scheduled events', () => {
    describe('when committed with events', () => {
        const { unitOfWork, appendMany, appendManyWithSchedules } = createUnitOfWork();

        it('should commit the events and the schedules in one append, keeping the last schedule of a key', async () => {
            unitOfWork.addEvent(EventSequenceId.eventLog, 'vessel-1', new TrialGranted(14));
            unitOfWork.addScheduledEvent(EventSequenceId.eventLog, expiry('first'));
            unitOfWork.addScheduledEvent(EventSequenceId.eventLog, expiry('second'));

            await unitOfWork.commit();

            expect(appendMany).not.toHaveBeenCalled();
            expect(appendManyWithSchedules).toHaveBeenCalledTimes(1);
            const [events, schedules] = appendManyWithSchedules.mock.calls[0];
            expect(events).toHaveLength(1);
            expect(schedules).toHaveLength(1);
            expect(schedules[0].event.endsAt).toEqual('second');
            expect(unitOfWork.getAppendResults()).toHaveLength(1);
            expect(unitOfWork.isSuccess).toBe(true);
        });
    });

    describe('when committed with events that carry named tags', () => {
        const { unitOfWork, appendManyWithSchedules } = createUnitOfWork();

        it('should pass the named tags with the events', async () => {
            unitOfWork.addEvent(EventSequenceId.eventLog, 'vessel-1', new TrialGranted(14), { namedTags: [new NamedTag('trial', 't-1')] });
            unitOfWork.addScheduledEvent(EventSequenceId.eventLog, expiry('first'));

            await unitOfWork.commit();

            const [events] = appendManyWithSchedules.mock.calls[0];
            expect(events[0].namedTags).toEqual([new NamedTag('trial', 't-1')]);
        });
    });

    describe('when committed without schedules', () => {
        const { unitOfWork, appendMany, appendManyWithSchedules } = createUnitOfWork();

        it('should use the plain append', async () => {
            unitOfWork.addEvent(EventSequenceId.eventLog, 'vessel-1', new TrialGranted(14));

            await unitOfWork.commit();

            expect(appendMany).toHaveBeenCalledTimes(1);
            expect(appendManyWithSchedules).not.toHaveBeenCalled();
        });
    });

    describe('when a later sequence has schedules the kernel cannot commit with its events', () => {
        const { unitOfWork, appendMany, appendManyWithSchedules } = createUnitOfWork([]);

        it('should refuse before sending any sequence', async () => {
            unitOfWork.addEvent(EventSequenceId.eventLog, 'vessel-1', new TrialGranted(14));
            unitOfWork.addEvent(new EventSequenceId('trials'), 'vessel-1', new TrialGranted(14));
            unitOfWork.addScheduledEvent(new EventSequenceId('trials'), expiry('later'));

            await expect(unitOfWork.commit()).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);
            expect(appendMany).not.toHaveBeenCalled();
            expect(appendManyWithSchedules).not.toHaveBeenCalled();
        });
    });

    describe('when constructed without settings and the event log says the kernel cannot commit schedules', () => {
        const appendMany = vi.fn().mockResolvedValue([result()]);
        const appendManyWithSchedules = vi.fn().mockResolvedValue({ events: [result()], schedules: [], errors: [], isSuccess: true });
        const hasKernelCapability = vi.fn().mockResolvedValue(false);
        const eventStore = {
            eventLog: { hasKernelCapability },
            getEventSequence: vi.fn().mockReturnValue({ appendMany, appendManyWithSchedules })
        } as unknown as IEventStore;
        const unitOfWork = new UnitOfWork(Guid.create(), vi.fn(), eventStore);

        it('should refuse before sending anything', async () => {
            unitOfWork.addEvent(EventSequenceId.eventLog, 'vessel-1', new TrialGranted(14));
            unitOfWork.addScheduledEvent(EventSequenceId.eventLog, expiry('later'));

            await expect(unitOfWork.commit()).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);
            expect(hasKernelCapability).toHaveBeenCalledWith(appendWithSchedulesCapability);
            expect(appendMany).not.toHaveBeenCalled();
            expect(appendManyWithSchedules).not.toHaveBeenCalled();
        });
    });

    describe('when constructed without settings, the event log cannot report capabilities and a later sequence has schedules', () => {
        const appendMany = vi.fn().mockResolvedValue([result()]);
        const appendManyWithSchedules = vi.fn().mockResolvedValue({ events: [result()], schedules: [], errors: [], isSuccess: true });
        const eventStore = {
            eventLog: {},
            getEventSequence: vi.fn().mockReturnValue({ appendMany, appendManyWithSchedules })
        } as unknown as IEventStore;
        const unitOfWork = new UnitOfWork(Guid.create(), vi.fn(), eventStore);

        it('should refuse before sending any sequence', async () => {
            unitOfWork.addEvent(EventSequenceId.eventLog, 'vessel-1', new TrialGranted(14));
            unitOfWork.addEvent(new EventSequenceId('trials'), 'vessel-1', new TrialGranted(14));
            unitOfWork.addScheduledEvent(new EventSequenceId('trials'), expiry('later'));

            await expect(unitOfWork.commit()).rejects.toBeInstanceOf(ScheduledAppendsNotSupported);
            expect(appendMany).not.toHaveBeenCalled();
            expect(appendManyWithSchedules).not.toHaveBeenCalled();
        });
    });

    describe('when there are schedules but no events', () => {
        const { unitOfWork, appendManyWithSchedules } = createUnitOfWork();

        it('should refuse, because there is nothing to commit them with', async () => {
            unitOfWork.addScheduledEvent(EventSequenceId.eventLog, expiry('later'));

            await expect(unitOfWork.commit()).rejects.toThrow('no events to commit them with');
            expect(appendManyWithSchedules).not.toHaveBeenCalled();
        });
    });

    describe('when rolled back', () => {
        const { unitOfWork, appendManyWithSchedules } = createUnitOfWork();

        it('should forget the schedules', async () => {
            unitOfWork.addEvent(EventSequenceId.eventLog, 'vessel-1', new TrialGranted(14));
            unitOfWork.addScheduledEvent(EventSequenceId.eventLog, expiry('later'));

            await unitOfWork.rollback();

            expect(appendManyWithSchedules).not.toHaveBeenCalled();
            expect(() => unitOfWork.addScheduledEvent(EventSequenceId.eventLog, expiry('later'))).toThrow('already rolled back');
        });
    });
});
