// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it, vi } from 'vitest';
import type { IUnitOfWorkManager } from '../../../../transactions/IUnitOfWorkManager.js';
import type { DecisionRead } from '../../DecisionRead.js';
import { Account, decisionReadsContext } from '../given/decision_reads.fixture.js';

chai.should();

describe.each([
    { hasCurrent: false, error: 'DecisionReadRequiresUnitOfWork' },
    { hasCurrent: true, error: 'UnitOfWorkDecisionReadsNotSupported' }
])('when the reader cannot enroll a decision read ($error)', ({ hasCurrent, error }) => {
    let context: ReturnType<typeof decisionReadsContext>;
    let failure: Error;

    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader('store', 'ns', { hasCurrent, current: {} } as IUnitOfWorkManager);
        failure = await Promise.resolve().then(() => reader.get(Account, 'key')).catch(caught => caught);
    });

    it('should reject the read', () => failure.constructor.name.should.equal(error));
    it('should not fold the model', () => context.fold.mock.calls.should.be.empty);
});

describe('when reading a decision model in an enrollment-capable unit of work', () => {
    let read: DecisionRead<Account>;
    const addDecisionRead = vi.fn();

    beforeEach(async () => {
        addDecisionRead.mockClear();
        const context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader('store', 'ns', { hasCurrent: true, current: { addDecisionRead } } as unknown as IUnitOfWorkManager);
        read = await reader.get(Account, 'key');
    });

    it('should give the unit of work the protected read returned to the caller', () => addDecisionRead.mock.calls.should.deep.equal([[read]]));
    it('should return a protected read', () => read.isProtected.should.be.true);
});
