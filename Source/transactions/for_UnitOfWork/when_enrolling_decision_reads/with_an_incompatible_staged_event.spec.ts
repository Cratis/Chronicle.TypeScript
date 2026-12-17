// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceId } from '../../../eventSequences/EventSequenceId.js';
import { BalanceChanged } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe.each([
    { id: EventSequenceId.eventLog, options: { concurrencyScope: { sequenceNumber: 4n } }, error: 'DecisionReadConflictsWithConcurrencyScope' },
    { id: new EventSequenceId('other'), options: undefined, error: 'DecisionReadSequenceNotSupportedInUnitOfWork' }
])('when staging a decision read and an incompatible event ($error)', ({ id, options, error }) => {
    describe.each([true, false])('with the event staged first: %s', eventFirst => {
        let failure: string;
        let eventCount: number;
        let enrolled: boolean | undefined;

        beforeEach(async () => {
            const { read, unit } = await a_unit_of_work_with_decision_reads();
            const decision = await read();
            const stageEvent = () => unit.addEvent(id, decision.key, new BalanceChanged(), options);
            const enroll = () => unit.addDecisionRead(decision);
            if (eventFirst) stageEvent();
            else enroll();
            failure = await Promise.resolve().then(eventFirst ? enroll : stageEvent).then(() => '', caught => caught.constructor.name);
            eventCount = unit.getEvents().length;
            enrolled = unit.hasEnrolledDecisionReads;
        });

        it('should refuse to mix them in the same unit of work', () => failure.should.equal(error));
        it('should keep only the original staged event, if any', () => eventCount.should.equal(eventFirst ? 1 : 0));
        it('should keep only the original enrollment, if any', () => enrolled!.should.equal(!eventFirst));
    });
});
