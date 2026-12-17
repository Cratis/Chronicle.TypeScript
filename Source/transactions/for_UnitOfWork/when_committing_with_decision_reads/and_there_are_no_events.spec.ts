// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe('when committing an enrolled decision read without events', () => {
    let context: Awaited<ReturnType<typeof a_unit_of_work_with_decision_reads>>;

    beforeEach(async () => {
        context = await a_unit_of_work_with_decision_reads();
        context.unit.addDecisionRead(await context.read());
        await context.unit.commit();
    });

    it('should send an empty event batch to the kernel', () => context.append.mock.calls.map(([request]) => request.Events).should.deep.equal([[]]));
    it('should send the guard alongside the empty batch', () => context.append.mock.calls[0][0].ConcurrencyScopes.should.have.lengthOf(1));
    it('should report successful validation', () => context.unit.isSuccess.should.be.true);
});
