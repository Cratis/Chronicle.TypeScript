// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid } from '@cratis/fundamentals';
import { describe, expect, it, vi } from 'vitest';
import type { IEventStore } from '../../../IEventStore.js';
import { appendReactorSideEffects } from '../../../reactors/ReactorSideEffects.js';
import { UnitOfWork } from '../../../transactions/UnitOfWork.js';
import { EventSequence, EventSequenceId, EventSequenceNumber } from '../../index.js';
import { a_sequence, an_event_type, ExtendedAddress } from './given.fixture.js';

const due = new Date('2030-01-01T00:00:00Z');
const entry = (event: object) => ({ eventSourceId: 'order', event });

async function commitUnitOfWork(sequence: EventSequence, event: object) {
    const store = { getEventSequence: () => sequence } as IEventStore;
    const unit = new UnitOfWork(Guid.create(), vi.fn(), store);
    unit.addEvent(EventSequenceId.eventLog, 'order', event);
    await unit.commit();
}

describe('when sending subclass members through another append boundary', () => {
    it.each<[string, (sequence: EventSequence, event: object) => Promise<unknown>]>([
        ['appendMany', (sequence, event) => sequence.appendMany('order', [event])],
        ['unit of work', commitUnitOfWork],
        ['reactor effect', (sequence, event) => appendReactorSideEffects(sequence, event, 'order', 'Default', 'order')],
        ['scheduled append', (sequence, event) => sequence.scheduleAppend('key', due, 'order', event)],
        ['batch with a scheduled append', (sequence, event) => sequence.appendManyWithSchedules([
            entry(new (an_event_type('subclass-immediate'))())
        ], [{ ...entry(event), key: 'key', due }])],
        ['revise', (sequence, event) => sequence.revise(new EventSequenceNumber(0n), event)],
        ['import', async (sequence, event) => {
            const session = await sequence.beginImport();
            await session.add([entry(event)]);
        }]
    ])('should warn for %s', async (variant, send) => {
        const { sequence, log } = a_sequence();
        const eventTypeId = `subclass-via-${variant}`;
        const Event = an_event_type(eventTypeId);
        await send(sequence, Object.assign(new Event(), { address: new ExtendedAddress() }));
        expect(log.mock.calls.map(([entry]) => entry.attributes)).toEqual([
            expect.objectContaining({ eventTypeId, path: 'address', members: expect.arrayContaining(['contact', 'postalCode']) })
        ]);
    });

    it('should warn at prepare, not when the prepared event is appended', async () => {
        const { sequence, log } = a_sequence();
        const Event = an_event_type('subclass-prepared');
        const prepared = await sequence.prepare(Object.assign(new Event(), { address: new ExtendedAddress() }));
        expect(log).toHaveBeenCalledTimes(1);
        await sequence.appendPrepared('order', prepared);
        expect(log).toHaveBeenCalledTimes(1);
    });
});
