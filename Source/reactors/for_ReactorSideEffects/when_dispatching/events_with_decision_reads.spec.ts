// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createHash } from 'node:crypto';
import { AppendOutcome } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it, vi } from 'vitest';
import type { EventContext } from '../../../events/EventContext.js';
import type { IEventLog } from '../../../eventSequences/IEventLog.js';
import { EventsWithDecisionReads } from '../../../readModels/decisionReads/EventsWithDecisionReads.js';
import { Account, BalanceChanged, decisionReadsContext } from '../../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { ReactorDelivery } from '../../ReactorDelivery.js';
import { dispatchReactorSideEffects } from '../../ReactorSideEffects.js';

chai.should();
type Context = ReturnType<typeof decisionReadsContext>;
const triggeredBy = { eventSourceId: 'trigger', eventStreamType: 'Default', eventStreamId: 'trigger' } as EventContext;
class LimitReactor {}
const delivery = new ReactorDelivery('limit-reactor', 'store', 'ns', 'event-log', 'trigger', 7n);
const guardOnAccount = {
    EventSourceId: 'account',
    Scope: {
        EventSourceId: true, EventSourceType: '', EventStreamId: '', EventStreamType: '',
        SequenceNumber: 4n, ExpectsNoMatchingEvent: false,
        EventTypes: [{ Id: 'balance-changed-for-decisions', Generation: 1, Tombstone: false }]
    }
};

/** The .NET ReactorDelivery.ReturnedEffectKey derivation, for the default effect epoch. */
function returnedEffectKey(index: number) {
    const parts = ['limit-reactor', 'store', 'ns', 'event-log', 'trigger', '7', '0', 'returned', String(index)];
    return createHash('sha256').update(parts.map(part => `${part.length}:${part}|`).join(''), 'utf8').digest('hex').toUpperCase();
}

async function readAccount(context: Context) {
    await context.projections.register();
    context.setFoldPosition(4n, 2n);
    return context.reader().getDetached(Account, 'account');
}

async function dispatch(context: Context, result: EventsWithDecisionReads, logger = { warn: vi.fn() }, deliveredTo = delivery) {
    await dispatchReactorSideEffects(context.sequence() as unknown as IEventLog, result, triggeredBy, LimitReactor, 'store', 'ns', undefined,
        { delivery: deliveredTo, logger });
}

const toLedger = () => [{ eventSourceId: 'ledger', event: new BalanceChanged() }, { eventSourceId: 'ledger', event: new BalanceChanged() }];

describe('when a reactor returns events guarded by a decision read', () => {
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        const read = await readAccount(context);
        context.appendOnce.mockResolvedValueOnce({ Response: { SequenceNumbers: [9n, 10n], Outcomes: [AppendOutcome.Committed, AppendOutcome.Committed], IsSuccess: true } });
        await dispatch(context, new EventsWithDecisionReads(toLedger(), [read]));
    });
    it('should append the events in one keyed request', () => context.appendOnce.mock.calls.map(([request]) => request.Events.length).should.deep.equal([2]));
    it('should key each event by its delivery and position', () =>
        context.appendOnce.mock.calls[0][0].Events.map(_ => _.IdempotencyKey).should.deep.equal([returnedEffectKey(0), returnedEffectKey(1)]));
    it('should guard the append with the boundary of the read, even on a source the batch does not write', () =>
        context.appendOnce.mock.calls[0][0].ConcurrencyScopes.should.deep.include(guardOnAccount));
    it('should not send an unkeyed append', () => context.append.mock.calls.length.should.equal(0));
});

describe('when a guarded batch committed but its reply was lost and the delivery is repeated', () => {
    let firstFailure: unknown;
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        context.appendOnce.mockRejectedValueOnce(new Error('Deadline exceeded'));
        context.appendOnce.mockResolvedValueOnce({ Response: {
            SequenceNumbers: [9n, 10n], Outcomes: [AppendOutcome.AlreadyAppended, AppendOutcome.AlreadyAppended], IsSuccess: true
        } });
        firstFailure = await dispatch(context, new EventsWithDecisionReads(toLedger(), [await readAccount(context)])).catch(error => error);
        await dispatch(context, new EventsWithDecisionReads(toLedger(), [await readAccount(context)]));
    });
    it('should fail the first handling', () => (firstFailure as Error).message.should.equal('Deadline exceeded'));
    it('should repeat the same keys, so the kernel recognizes the committed batch', () =>
        context.appendOnce.mock.calls.map(([request]) => request.Events.map(_ => _.IdempotencyKey))
            .should.deep.equal([[returnedEffectKey(0), returnedEffectKey(1)], [returnedEffectKey(0), returnedEffectKey(1)]]));
    it('should accept the already appended batch without an unkeyed append', () => context.append.mock.calls.length.should.equal(0));
});

describe('when a competing append passed the boundary of the read a reactor decided on', () => {
    let failure: unknown;
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        const read = await readAccount(context);
        context.appendOnce.mockResolvedValueOnce({ Response: { SequenceNumbers: [], Outcomes: [], IsSuccess: false, ConcurrencyViolations: [
            { EventSourceId: 'account', ExpectedSequenceNumber: 4n, ActualSequenceNumber: 5n }
        ] } });
        failure = await dispatch(context, new EventsWithDecisionReads(toLedger(), [read])).catch(error => error);
    });
    it('should fail the handling so the partition fails and is retried', () => (failure as Error).message.should.match(/concurrency conflict for event source 'account'/i));
    it('should not retry the append itself', () => context.appendOnce.mock.calls.length.should.equal(1));
});

describe('when the kernel lacks idempotent appends', () => {
    let logger: { warn: ReturnType<typeof vi.fn> };
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        context.hasKernelCapability.mockResolvedValue(false);
        logger = { warn: vi.fn() };
        const deliveredTo = new ReactorDelivery(crypto.randomUUID(), 'store', 'ns', 'event-log', 'trigger', 7n);
        const read = await readAccount(context);
        context.append.mockResolvedValue({ Response: { SequenceNumbers: [9n, 10n], IsSuccess: true } });
        await dispatch(context, new EventsWithDecisionReads(toLedger(), [read]), logger, deliveredTo);
        await dispatch(context, new EventsWithDecisionReads(toLedger(), [read]), logger, deliveredTo);
    });
    it('should append unkeyed, guarded by the read', () => context.append.mock.calls.map(([request]) => request.ConcurrencyScopes.some(scope => chai.util.eql(scope, guardOnAccount))).should.deep.equal([true, true]));
    it('should warn once for the reactor', () => logger.warn.mock.calls.length.should.equal(1));
});

describe('when the kernel has idempotent appends but does not keep decision guards on keyed appends', () => {
    let logger: { warn: ReturnType<typeof vi.fn> };
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        context.hasKernelCapability.mockImplementation(async (capability: string) => capability === 'idempotent-appends');
        logger = { warn: vi.fn() };
        const deliveredTo = new ReactorDelivery(crypto.randomUUID(), 'store', 'ns', 'event-log', 'trigger', 7n);
        const read = await readAccount(context);
        context.append.mockResolvedValue({ Response: { SequenceNumbers: [9n, 10n], IsSuccess: true } });
        await dispatch(context, new EventsWithDecisionReads(toLedger(), [read]), logger, deliveredTo);
        await dispatch(context, new EventsWithDecisionReads(toLedger(), [read]), logger, deliveredTo);
    });
    it('should not send a keyed append', () => context.appendOnce.mock.calls.length.should.equal(0));
    it('should append unkeyed, guarded by the read', () => context.append.mock.calls.map(([request]) => request.ConcurrencyScopes.some(scope => chai.util.eql(scope, guardOnAccount))).should.deep.equal([true, true]));
    it('should warn once for the reactor', () => logger.warn.mock.calls.length.should.equal(1));
});

describe('when a reactor returns no events guarded by a decision read', () => {
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        await dispatch(context, new EventsWithDecisionReads([], [await readAccount(context)]));
    });
    it('should not append', () => (context.append.mock.calls.length + context.appendOnce.mock.calls.length).should.equal(0));
});

describe('when events are returned without a decision read to guard them', () => {
    it('should refuse to create the result', () => (() => new EventsWithDecisionReads([], [])).should.throw('At least one decision read is required.'));
});
