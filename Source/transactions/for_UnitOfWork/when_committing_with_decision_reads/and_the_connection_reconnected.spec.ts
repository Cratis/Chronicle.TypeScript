// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { DecisionReadTargetMismatch } from '../../../readModels/decisionReads/DecisionReadTargetMismatch.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe('when committing after the connection reconnected since an enrolled read', () => {
    let context: Awaited<ReturnType<typeof a_unit_of_work_with_decision_reads>>;
    let failure: unknown;

    beforeEach(async () => {
        context = await a_unit_of_work_with_decision_reads();
        context.unit.addDecisionRead(await context.read());
        context.reconnect();
        failure = await context.unit.commit().catch(error => error);
    });

    it('should refuse the target', () => failure!.should.be.instanceOf(DecisionReadTargetMismatch));
    it('should not contact the kernel to append', () => context.append.mock.calls.should.have.length(0));
    it('should report a failed commit', () => context.unit.isSuccess.should.be.false);
});
