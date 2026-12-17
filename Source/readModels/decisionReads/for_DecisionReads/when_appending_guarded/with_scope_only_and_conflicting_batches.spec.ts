// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { DecisionReadValidateOnlyNotSupported, type DecisionRead, type GuardedAppendResult } from '../../index.js';
import { Account, BalanceChanged, Closure, decisionReadsContext, unavailable } from '../given/decision_reads.fixture.js';

chai.should();
type Context = ReturnType<typeof decisionReadsContext>;

describe.each([4n, unavailable])('when validating two reads for one key at boundary %s', boundary => {
    let context: Context;
    let result: GuardedAppendResult;
    let first: DecisionRead<Account>;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        await context.registerFor(Closure);
        const reader = context.reader();
        context.setFoldPosition(boundary, boundary === unavailable ? unavailable : 2n);
        first = await reader.getDetached(Account, 'key');
        context.setFoldPosition(8n, 8n);
        const second = await reader.getDetached(Closure, 'key');
        result = await reader.appendMany(context.sequence(), [], [first, second, first]);
    });
    it('should return the expected existence at the first read', () => first.exists.should.equal(boundary !== unavailable));
    it('should validate without sending events', () => context.append.mock.calls[0][0].Events.should.deep.equal([]));
    it('should combine event types at the earliest boundary', () => context.append.mock.calls[0][0].ConcurrencyScopes.should.deep.equal([{
        EventSourceId: 'key',
        Scope: {
            EventSourceId: true, EventSourceType: '', EventStreamId: '', EventStreamType: '',
            SequenceNumber: boundary, ExpectsNoMatchingEvent: boundary === unavailable,
            EventTypes: [
                { Id: 'balance-changed-for-decisions', Generation: 1, Tombstone: false },
                { Id: 'account-closed-for-decisions', Generation: 1, Tombstone: false }
            ]
        }
    }]));
    it('should report successful validation', () => result.isSuccess.should.be.true);
});

describe('when the kernel does not support validate-only', () => {
    let failure: unknown;
    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader();
        const read = await reader.getDetached(Account, 'key');
        context.append.mockResolvedValueOnce({ ValidationResults: [{ Message: 'At least one event is required.' }] } as never);
        failure = await reader.appendMany(context.sequence(), [], [read]).catch(error => error);
    });
    it('should fail closed with the unsupported error', () => failure!.should.be.instanceOf(DecisionReadValidateOnlyNotSupported));
});

describe.each([
    { description: 'a validate-only batch', events: [] },
    { description: 'a guarded append', events: [{ eventSourceId: 'unrelated', event: new BalanceChanged() }] }
])('when multiple guards conflict in $description', ({ events }) => {
    let result: GuardedAppendResult;
    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        await context.registerFor(Closure);
        const reader = context.reader();
        const first = await reader.getDetached(Account, 'key-1');
        const second = await reader.getDetached(Account, 'key-2');
        const third = await reader.getDetached(Closure, 'key-1');
        const current = await reader.getDetached(Account, 'key-3');
        context.append.mockResolvedValueOnce({ Response: { SequenceNumbers: [], IsSuccess: false, ConcurrencyViolations: [
            { EventSourceId: 'key-1', ExpectedSequenceNumber: 4n, ActualSequenceNumber: 6n },
            { EventSourceId: 'key-2', ExpectedSequenceNumber: 4n, ActualSequenceNumber: 7n }
        ] } } as never);
        result = await reader.appendMany(context.sequence(), events, [first, first, second, third, current]);
    });
    it('should expose every violation', () => result.concurrencyViolations.map(violation => [
        violation.eventSourceId, violation.expectedSequenceNumber.value, violation.actualSequenceNumber.value
    ]).should.deep.equal([['key-1', 4n, 6n], ['key-2', 4n, 7n]]));
    it('should identify the distinct conflicting reads only', () => result.conflicts.should.deep.equal([
        { readModelType: Account, key: 'key-1' }, { readModelType: Account, key: 'key-2' }, { readModelType: Closure, key: 'key-1' }
    ]));
    it('should report failure', () => result.isSuccess.should.be.false);
});
