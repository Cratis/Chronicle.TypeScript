// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid } from '@cratis/fundamentals';
import { vi } from 'vitest';
import { EventSequenceId } from '../../../eventSequences/EventSequenceId.js';
import type { IEventStore } from '../../../IEventStore.js';
import { Account, decisionReadsContext } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { UnitOfWork } from '../../UnitOfWork.js';

export async function a_unit_of_work_with_decision_reads() {
    const context = decisionReadsContext();
    await context.projections.register();
    const eventLog = context.sequence();
    const store: { name: { value: string }; namespace: { value: string }; eventLog: unknown; getEventSequence: (id: EventSequenceId) => unknown } = {
        name: { value: 'store' }, namespace: { value: 'ns' }, eventLog,
        getEventSequence: (id: EventSequenceId) => id.value === EventSequenceId.eventLog.value ? eventLog : context.sequence(id)
    };
    const completed = vi.fn();
    const unit = new UnitOfWork(Guid.create(), completed, store as unknown as IEventStore);
    const reader = context.reader();
    return { ...context, store, unit, completed, read: (key = 'key') => reader.getDetached(Account, key) };
}
