// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { DecisionRead } from '../../../readModels/decisionReads/DecisionRead.js';
import { Account, decisionReadsContext } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe.each([
    { store: '', namespace: '', error: 'UnprotectedDecisionRead' },
    { store: 'other', namespace: 'ns', error: 'DecisionReadTargetMismatch' },
    { store: 'store', namespace: 'other', error: 'DecisionReadTargetMismatch' }
])('when enrolling a read that is not protected for this target ($store, $namespace)', ({ store, namespace, error }) => {
    let failure: string;
    let enrolled: boolean | undefined;

    beforeEach(async () => {
        const { reader, unit } = await a_unit_of_work_with_decision_reads();
        const decision = store ? await reader(store, namespace).getDetached(Account, 'key') : DecisionRead.unprotected(Account, 'key', null);
        failure = await Promise.resolve().then(() => unit.addDecisionRead(decision)).then(() => '', caught => caught.constructor.name);
        enrolled = unit.hasEnrolledDecisionReads;
    });

    it('should reject the read', () => failure.should.equal(error));
    it('should not enroll a guard for it', () => enrolled!.should.be.false);
});

describe('when enrolling a read made through another connection to a store with the same names', () => {
    let failure: string;
    let enrolled: boolean | undefined;

    beforeEach(async () => {
        const { unit } = await a_unit_of_work_with_decision_reads();
        const other = decisionReadsContext();
        await other.projections.register();
        const decision = await other.reader().getDetached(Account, 'key');
        failure = await Promise.resolve().then(() => unit.addDecisionRead(decision)).then(() => '', caught => caught.constructor.name);
        enrolled = unit.hasEnrolledDecisionReads;
    });

    it('should reject the read', () => failure.should.equal('DecisionReadTargetMismatch'));
    it('should not enroll a guard for it', () => enrolled!.should.be.false);
});
