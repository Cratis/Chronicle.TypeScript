// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceId } from '../../../eventSequences/EventSequenceId.js';
import { BalanceChanged } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe('when enrolling a decision read after commit has started', () => {
    let failure: string;

    beforeEach(async () => {
        const { append, read, unit } = await a_unit_of_work_with_decision_reads();
        const decision = await read();
        unit.addEvent(EventSequenceId.eventLog, decision.key, new BalanceChanged());
        append.mockResolvedValueOnce({ Response: { SequenceNumbers: [5n], IsSuccess: true } });
        const commit = unit.commit();
        failure = await Promise.resolve().then(() => unit.addDecisionRead(decision)).then(() => '', error => error.constructor.name);
        await commit;
    });

    it('should refuse a guard that would otherwise be missed by the in-flight append', () => failure.should.equal('DecisionReadAfterCompletion'));
});
