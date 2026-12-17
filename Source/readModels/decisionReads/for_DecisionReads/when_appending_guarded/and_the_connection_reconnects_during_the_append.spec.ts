// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceId } from '../../../../eventSequences/EventSequenceId.js';
import { DecisionReadTargetMismatch } from '../../index.js';
import { Account, BalanceChanged, decisionReadsContext } from '../given/decision_reads.fixture.js';

chai.should();

describe('when the connection reconnects after the guards are checked and before the append is sent', () => {
    let failure: unknown;
    let context: ReturnType<typeof decisionReadsContext>;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader();
        const read = await reader.getDetached(Account, 'key');
        const sequence = context.sequence(EventSequenceId.eventLog, 'store', 'ns', [() => context.reconnect()]);
        failure = await reader.appendMany(sequence, [{ eventSourceId: 'key', event: new BalanceChanged() }], [read]).catch(error => error);
    });
    it('should refuse the target', () => failure!.should.be.instanceOf(DecisionReadTargetMismatch));
    it('should not send the append on either channel', () => [...context.append.mock.calls, ...context.appendAfterReconnect.mock.calls].should.have.length(0));
});
