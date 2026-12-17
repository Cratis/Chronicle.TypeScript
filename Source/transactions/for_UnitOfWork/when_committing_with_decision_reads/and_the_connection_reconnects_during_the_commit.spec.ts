// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceId } from '../../../eventSequences/EventSequenceId.js';
import { DecisionReadTargetMismatch } from '../../../readModels/decisionReads/DecisionReadTargetMismatch.js';
import { BalanceChanged } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe('when the connection reconnects after the guards are checked and before the commit is sent', () => {
    let context: Awaited<ReturnType<typeof a_unit_of_work_with_decision_reads>>;
    let failure: unknown;

    beforeEach(async () => {
        context = await a_unit_of_work_with_decision_reads();
        context.unit.addDecisionRead(await context.read());
        context.unit.addEvent(EventSequenceId.eventLog, 'key', new BalanceChanged());
        context.store.eventLog = context.sequence(EventSequenceId.eventLog, 'store', 'ns', [() => context.reconnect()]);
        failure = await context.unit.commit().catch(error => error);
    });

    it('should refuse the target', () => failure!.should.be.instanceOf(DecisionReadTargetMismatch));
    it('should not send the append on either channel', () => [...context.append.mock.calls, ...context.appendAfterReconnect.mock.calls].should.have.length(0));
    it('should report a failed commit', () => context.unit.isSuccess.should.be.false);
});
