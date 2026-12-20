// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import type { EventContext } from '../../../events/EventContext.js';
import type { IEventLog } from '../../../eventSequences/IEventLog.js';
import { EventsWithDecisionReads } from '../../../readModels/decisionReads/EventsWithDecisionReads.js';
import { Account, BalanceChanged, decisionReadsContext } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { dispatchReactorSideEffects } from '../../ReactorSideEffects.js';

chai.should();
type Context = ReturnType<typeof decisionReadsContext>;
const triggeredBy = { eventSourceId: 'trigger', eventStreamType: 'Default', eventStreamId: 'trigger' } as EventContext;
class LimitReactor {}

async function readAccount(context: Context) {
    await context.projections.register();
    context.setFoldPosition(4n, 2n);
    return context.reader().getDetached(Account, 'account');
}

describe('when a reactor returns events guarded by a decision read', () => {
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        const read = await readAccount(context);
        context.append.mockResolvedValueOnce({ Response: { SequenceNumbers: [9n], IsSuccess: true } } as never);
        await dispatchReactorSideEffects(context.sequence() as unknown as IEventLog,
            new EventsWithDecisionReads([{ eventSourceId: 'account', event: new BalanceChanged() }], [read]),
            triggeredBy, LimitReactor, 'store', 'ns');
    });
    it('should append the events in one request', () => context.append.mock.calls.map(([request]) => request.Events.length).should.deep.equal([1]));
    it('should guard the append with the boundary of the read', () => context.append.mock.calls[0][0].ConcurrencyScopes.should.deep.equal([{
        EventSourceId: 'account',
        Scope: {
            EventSourceId: true, EventSourceType: '', EventStreamId: '', EventStreamType: '',
            SequenceNumber: 4n, ExpectsNoMatchingEvent: false,
            EventTypes: [{ Id: 'balance-changed-for-decisions', Generation: 1, Tombstone: false }]
        }
    }]));
});

describe('when a competing append passed the boundary of the read a reactor decided on', () => {
    let failure: unknown;
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        const read = await readAccount(context);
        context.append.mockResolvedValueOnce({ Response: { SequenceNumbers: [], IsSuccess: false, ConcurrencyViolations: [
            { EventSourceId: 'account', ExpectedSequenceNumber: 4n, ActualSequenceNumber: 5n }
        ] } } as never);
        failure = await dispatchReactorSideEffects(context.sequence() as unknown as IEventLog,
            new EventsWithDecisionReads([{ eventSourceId: 'account', event: new BalanceChanged() }], [read]),
            triggeredBy, LimitReactor, 'store', 'ns').catch(error => error);
    });
    it('should fail the handling so the partition fails and is retried', () => (failure as Error).message.should.match(/concurrency conflict for event source 'account'/i));
    it('should not retry the append itself', () => context.append.mock.calls.length.should.equal(1));
});

describe('when a reactor returns no events guarded by a decision read', () => {
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        const read = await readAccount(context);
        await dispatchReactorSideEffects(context.sequence() as unknown as IEventLog, new EventsWithDecisionReads([], [read]),
            triggeredBy, LimitReactor, 'store', 'ns');
    });
    it('should not append', () => context.append.mock.calls.length.should.equal(0));
});

describe('when events are returned without a decision read to guard them', () => {
    it('should refuse to create the result', () => (() => new EventsWithDecisionReads([], [])).should.throw('At least one decision read is required.'));
});
