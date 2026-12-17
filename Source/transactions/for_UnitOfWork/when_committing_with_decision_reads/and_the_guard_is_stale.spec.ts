// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceId } from '../../../eventSequences/EventSequenceId.js';
import { Account, BalanceChanged, Closure } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';
import type { UnitOfWork } from '../../UnitOfWork.js';

chai.should();

describe.each([false, true])('when committing stale decision reads (with events and a schedule: %s)', withEvents => {
    let unit: UnitOfWork;
    let sentBatch: { Events: object[]; Schedules?: object[] };

    beforeEach(async () => {
        const context = await a_unit_of_work_with_decision_reads();
        unit = context.unit;
        const first = await context.read('first');
        unit.addDecisionRead(first);
        unit.addDecisionRead(first);
        await context.registerFor(Closure);
        unit.addDecisionRead(await context.reader().getDetached(Closure, 'first'));
        unit.addDecisionRead(await context.read('second'));
        unit.addDecisionRead(await context.read('current'));
        if (withEvents) {
            unit.addEvent(EventSequenceId.eventLog, 'current', new BalanceChanged());
            unit.addScheduledEvent(EventSequenceId.eventLog, {
                key: 'schedule', due: new Date('2027-12-15T10:00:00Z'), eventSourceId: 'current', event: new BalanceChanged()
            });
        }
        context.append.mockResolvedValueOnce({ Response: { SequenceNumbers: [], IsSuccess: false, ConcurrencyViolations: [
            { EventSourceId: 'first', ExpectedSequenceNumber: 4n, ActualSequenceNumber: 6n },
            { EventSourceId: 'second', ExpectedSequenceNumber: 4n, ActualSequenceNumber: 7n }
        ] } });
        await unit.commit();
        sentBatch = context.append.mock.calls[0][0];
    });

    it('should report the unsuccessful commit', () => unit.isSuccess.should.be.false);
    it('should report every concurrency violation', () => unit.getConcurrencyViolations().map(violation => violation.eventSourceId)
        .should.deep.equal(['first', 'second']));
    it('should report each distinct stale model and key', () => unit.getDecisionConflicts().should.have.deep.members([
        { readModelType: Account, key: 'first' }, { readModelType: Closure, key: 'first' }, { readModelType: Account, key: 'second' }
    ]));
    it('should send the schedule with the guarded events, if scheduled', () => (sentBatch.Schedules ?? []).should.have.lengthOf(withEvents ? 1 : 0));
});
