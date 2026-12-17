// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe.each(['commit', 'rollback'] as const)('when enrolling a decision read after %s', action => {
    let failure: string;

    beforeEach(async () => {
        const { read, unit } = await a_unit_of_work_with_decision_reads();
        const decision = await read();
        await unit[action]();
        failure = await Promise.resolve().then(() => unit.addDecisionRead(decision)).then(() => '', error => error.constructor.name);
    });

    it('should refuse enrollment after completion', () => failure.should.equal('DecisionReadAfterCompletion'));
});
