// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceId } from '../../../../eventSequences/EventSequenceId.js';
import type { IEventSequence } from '../../../../eventSequences/IEventSequence.js';
import { DecisionRead, DecisionReadTargetMismatch, UnprotectedDecisionRead } from '../../index.js';
import { Account, decisionReadsContext } from '../given/decision_reads.fixture.js';

chai.should();

type Context = ReturnType<typeof decisionReadsContext>;

const wrongSequences: [string, (context: Context) => IEventSequence][] = [
    ['a custom sequence', context => context.sequence(new EventSequenceId('custom'))],
    ['another store', context => context.sequence(EventSequenceId.eventLog, 'other')],
    ['another namespace', context => context.sequence(EventSequenceId.eventLog, 'store', 'other')],
    ['a custom event-log implementation', () => ({ id: EventSequenceId.eventLog }) as IEventSequence]
];

describe.each(wrongSequences)('when appending guarded events to %s', (_, sequence) => {
    let failure: unknown;
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader();
        const read = await reader.getDetached(Account, 'key');
        failure = await reader.appendMany(sequence(context), [], [read]).catch(error => error);
    });
    it('should refuse the target', () => failure!.should.be.instanceOf(DecisionReadTargetMismatch));
    it('should not contact the kernel to append', () => context.append.mock.calls.should.have.length(0));
});

describe.each([['other-store', 'ns'], ['store', 'other-namespace']])('when mixing a guard from %s/%s with a local guard', (store, ns) => {
    let failure: unknown;
    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader();
        const read = await reader.getDetached(Account, 'key');
        const other = await context.reader(store, ns).getDetached(Account, 'key');
        failure = await reader.appendMany(context.sequence(), [], [read, other]).catch(error => error);
    });
    it('should refuse the mixed guards', () => failure!.should.be.instanceOf(DecisionReadTargetMismatch));
});

describe('when appending to an event log with the same names on another connection', () => {
    let failure: unknown;
    let reading: Context;
    let writing: Context;
    beforeEach(async () => {
        reading = decisionReadsContext();
        writing = decisionReadsContext();
        await reading.projections.register();
        const reader = reading.reader();
        const read = await reader.getDetached(Account, 'key');
        failure = await reader.appendMany(writing.sequence(), [], [read]).catch(error => error);
    });
    it('should refuse the target', () => failure!.should.be.instanceOf(DecisionReadTargetMismatch));
    it('should not contact either kernel to append', () => [...reading.append.mock.calls, ...writing.append.mock.calls].should.have.length(0));
});

describe('when appending with a read made before the connection reconnected', () => {
    let failure: unknown;
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader();
        const read = await reader.getDetached(Account, 'key');
        context.reconnect();
        failure = await reader.appendMany(context.sequence(), [], [read]).catch(error => error);
    });
    it('should refuse the target', () => failure!.should.be.instanceOf(DecisionReadTargetMismatch));
    it('should not contact the kernel to append', () => context.append.mock.calls.should.have.length(0));
});

describe.each(['ordinary', 'copied'])('when using a %s read as a guard', kind => {
    let failure: unknown;
    let context: Context;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        const reader = context.reader();
        const read = kind === 'ordinary' ? DecisionRead.unprotected(Account, 'key', null) : { ...await reader.getDetached(Account, 'key') };
        failure = await reader.appendMany(context.sequence(), [], [read]).catch(error => error);
    });
    it('should refuse the unprotected read', () => failure!.should.be.instanceOf(UnprotectedDecisionRead));
    it('should not contact the kernel to append', () => context.append.mock.calls.should.have.length(0));
});

describe('when appending without any guards', () => {
    let failure: unknown;
    beforeEach(async () => {
        const context = decisionReadsContext();
        failure = await context.reader().appendMany(context.sequence(), [], []).catch(error => error);
    });
    it('should reject the batch', () => failure!.should.be.instanceOf(Error));
});
