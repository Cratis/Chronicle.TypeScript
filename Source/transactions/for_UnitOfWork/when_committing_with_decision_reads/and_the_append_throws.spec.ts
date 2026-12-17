// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { a_unit_of_work_with_decision_reads } from '../given/a_unit_of_work_with_decision_reads.fixture.js';

chai.should();

describe('when a guarded commit throws', () => {
    let context: Awaited<ReturnType<typeof a_unit_of_work_with_decision_reads>>;
    const appendError = new Error('append failed');
    let failure: unknown;

    beforeEach(async () => {
        context = await a_unit_of_work_with_decision_reads();
        context.unit.addDecisionRead(await context.read());
        context.append.mockRejectedValueOnce(appendError);
        failure = await context.unit.commit().catch(error => error);
    });

    it('should rethrow the append failure', () => failure!.should.equal(appendError));
    it('should call the completion callback', () => context.completed.mock.calls.should.deep.equal([[context.unit]]));
    it('should report a failed commit', () => context.unit.isSuccess.should.be.false);
});
