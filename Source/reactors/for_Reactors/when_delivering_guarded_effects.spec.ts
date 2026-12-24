// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    AppendManyOnceResponse, AppendOutcome, ObservationState,
    type AppendManyOnce, type EventForEventSourceId, type EventsToObserve, type ReactorResult
} from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it } from 'vitest';
import { eventType } from '../../events/eventTypeDecorator.js';
import { EventsWithDecisionReads } from '../../readModels/decisionReads/EventsWithDecisionReads.js';
import type { IDecisionReads } from '../../readModels/decisionReads/IDecisionReads.js';
import { Account, BalanceChanged, decisionReadsContext } from '../../readModels/decisionReads/for_DecisionReads/given/decision_reads.fixture.js';
import { reactor } from '../reactor.js';
import { appended, observeReactorMessages, page } from './given/observe_reactor_messages.js';

chai.should();

const effectRequested = 'guarded-effect-requested';

@eventType(effectRequested)
class EffectRequested {}

function ledgerReactor(id: string, reader: IDecisionReads) {
    @reactor(id)
    class Ledger {
        async effectRequested(_event: EffectRequested) {
            const account = await reader.getDetached(Account, 'account');
            const events = ['ledger', 'audit'].map(eventSourceId => {
                const event = new BalanceChanged();
                event.balance = account.instance!.balance;
                return { eventSourceId, event };
            });
            return new EventsWithDecisionReads(events, [account]);
        }
    }
    return Ledger;
}

function guardBoundary(request: AppendManyOnce) {
    return request.ConcurrencyScopes.find(scope => scope.EventSourceId === 'account')?.Scope?.SequenceNumber;
}

/** Models the guard-aware keyed append RPC; reads, dispatch and append preparation stay in the SDK. */
async function a_guard_aware_kernel() {
    const kernel = decisionReadsContext();
    await kernel.projections.register();
    kernel.setFoldPosition(7n, 2n);
    kernel.hasKernelCapability.mockImplementation(async capability => capability === 'idempotent-appends' || capability === 'keyed-append-guards');
    const reader = kernel.reader();
    const eventLog = kernel.sequence();
    const committed = new Map<string, { sequenceNumber: bigint; event: EventForEventSourceId }>();
    let accountTail = 2n;

    const applyAppendOnce = (request: AppendManyOnce) => {
        const expected = guardBoundary(request);
        if (expected !== undefined && expected < accountTail) {
            return { Response: AppendManyOnceResponse.fromPartial({
                HasConcurrencyViolations: true,
                ConcurrencyViolations: [{ EventSourceId: 'account', ExpectedSequenceNumber: expected, ActualSequenceNumber: accountTail }]
            }) };
        }

        const settlements = request.Events.map(({ Event, IdempotencyKey }) => {
            const existing = committed.get(IdempotencyKey);
            if (existing) return { sequenceNumber: existing.sequenceNumber, outcome: AppendOutcome.AlreadyAppended };
            const sequenceNumber = 9n + BigInt(committed.size);
            committed.set(IdempotencyKey, { sequenceNumber, event: Event! });
            return { sequenceNumber, outcome: AppendOutcome.Committed };
        });
        return { Response: AppendManyOnceResponse.fromPartial({
            IsSuccess: true, SequenceNumbers: settlements.map(_ => _.sequenceNumber), Outcomes: settlements.map(_ => _.outcome)
        }) };
    };
    kernel.appendOnce.mockImplementation(async request => applyAppendOnce(request));
    return {
        ...kernel, applyAppendOnce, committed,
        changeAccount() {
            accountTail = 8n;
            kernel.setFoldPosition(8n, 8n);
            kernel.fold.mockResolvedValue({ LastHandledEventSequenceNumber: 8n, ReadModel: '{"balance":12}' });
        },
        async deliver(observer: string, messages: EventsToObserve[]) {
            const { results } = await observeReactorMessages(ledgerReactor(observer, reader), [EffectRequested], messages, { eventLog, namespace: 'ns' });
            return results;
        }
    };
}

function delivery(id: bigint, ...sequenceNumbers: bigint[]) {
    return page(id, { trigger: sequenceNumbers.map(number => appended(effectRequested, 'trigger', number)) });
}

function partitionStates(results: ReactorResult[]) {
    return results.flatMap(result => result.Partitions.map(partition => [partition.Partition, partition.State, partition.LastSuccessfulObservation]));
}

describe('when delivering guarded reactor effects to a guard-aware kernel', () => {
    let kernel: Awaited<ReturnType<typeof a_guard_aware_kernel>>;

    beforeEach(async () => { kernel = await a_guard_aware_kernel(); });

    it('should fail a stale partition and append only effects from a fresh read on redelivery', async () => {
        kernel.appendOnce.mockImplementationOnce(async request => {
            kernel.changeAccount();
            return kernel.applyAppendOnce(request);
        });

        const results = await kernel.deliver('guarded-ledger', [delivery(40n, 7n), delivery(41n, 7n)]);

        partitionStates(results).should.deep.equal([
            ['trigger', ObservationState.Failed, 18446744073709551615n], ['trigger', ObservationState.Success, 7n]
        ]);
        kernel.appendOnce.mock.calls.map(([request]) => guardBoundary(request)).should.deep.equal([7n, 8n]);
        [...kernel.committed.values()].map(({ event }) => [event.EventSourceId, JSON.parse(event.Content)])
            .should.deep.equal([['ledger', { balance: 12 }], ['audit', { balance: 12 }]]);
    });

    it('should acknowledge a redelivery without another append after the commit reply is lost', async () => {
        kernel.appendOnce.mockImplementationOnce(async request => {
            kernel.applyAppendOnce(request);
            throw new Error('Deadline exceeded after commit');
        });

        const results = await kernel.deliver('guarded-ledger', [delivery(40n, 7n), delivery(41n, 7n)]);

        partitionStates(results).should.deep.equal([
            ['trigger', ObservationState.Failed, 18446744073709551615n], ['trigger', ObservationState.Success, 7n]
        ]);
        const keys = kernel.appendOnce.mock.calls.map(([request]) => request.Events.map(_ => _.IdempotencyKey));
        keys.should.have.length(2);
        keys[0].should.have.length(2);
        keys[0].every(key => key.length > 0).should.be.true;
        keys[1].should.deep.equal(keys[0]);
        kernel.committed.size.should.equal(2);
        kernel.append.mock.calls.should.be.empty;
    });

    it('should assign distinct keys per returned effect, triggering event, and observer', async () => {
        const message = delivery(40n, 6n, 7n);
        const first = await kernel.deliver('guarded-ledger', [message]);
        const second = await kernel.deliver('guarded-ledger-audit', [message]);

        partitionStates([...first, ...second]).should.deep.equal([
            ['trigger', ObservationState.Success, 7n], ['trigger', ObservationState.Success, 7n]
        ]);
        const keys = kernel.appendOnce.mock.calls.flatMap(([request]) => request.Events.map(_ => _.IdempotencyKey));
        keys.should.have.length(8);
        new Set(keys).size.should.equal(8);
        kernel.committed.size.should.equal(8);
    });
});
