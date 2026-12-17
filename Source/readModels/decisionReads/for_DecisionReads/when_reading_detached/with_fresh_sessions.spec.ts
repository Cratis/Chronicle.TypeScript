// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { DecisionReadRefusalReason as Reason, DecisionReadRefused, type DecisionRead } from '../../index.js';
import { Account, decisionReadsContext, GuidAccount } from '../given/decision_reads.fixture.js';

chai.should();

const invalidKeys = [
    ...['', '*', 'a#b', ' a', 'a '].map(key => ({ type: Account, key })),
    ...['not-a-guid', '42C644E1-4EE4-4F80-ACF2-E31DB9722D88'].map(key => ({ type: GuidAccount, key }))
];

describe.each(invalidKeys)('when reading with invalid key $key', ({ type, key }) => {
    let failure: unknown;
    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        await context.registerFor(GuidAccount);
        failure = await context.reader().getDetached<Account | GuidAccount>(type, key).catch(error => error);
    });
    it('should refuse the key', () => (failure as DecisionReadRefused).reason.should.equal(Reason.InvalidKey));
});

describe('when kernel and client definitions disagree', () => {
    let failure: unknown;
    let context: ReturnType<typeof decisionReadsContext>;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        context.definitions.delete('Account');
        failure = await context.reader().getDetached(Account, 'key').catch(error => error);
    });
    it('should refuse to guard the model', () => (failure as DecisionReadRefused).reason.should.equal(Reason.DefinitionMismatch));
    it('should not start a fold', () => context.fold.mock.calls.should.have.length(0));
});

describe('when the fold never catches the matching probe', () => {
    let failure: unknown;
    let context: ReturnType<typeof decisionReadsContext>;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        context.fold.mockResolvedValue({ LastHandledEventSequenceNumber: 1n, ReadModel: '{"balance":1}' });
        failure = await context.reader().getDetached(Account, 'key').catch(error => error);
    });
    it('should refuse the incomplete fold', () => (failure as DecisionReadRefused).reason.should.equal(Reason.FoldIncomplete));
    it('should use three distinct sessions', () => new Set(context.fold.mock.calls.map(([request]) => request.SessionId)).size.should.equal(3));
    it('should release every session', () => context.dehydrate.mock.calls.should.deep.equal(context.fold.mock.calls));
});

describe('when the fold overtakes the boundary once', () => {
    let read: DecisionRead<Account>;
    let context: ReturnType<typeof decisionReadsContext>;
    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        context.fold.mockResolvedValueOnce({ LastHandledEventSequenceNumber: 5n, ReadModel: '{"balance":1}' });
        context.dehydrate.mockRejectedValueOnce(new Error('session already closed'));
        read = await context.reader().getDetached(Account, 'key');
    });
    it('should return a protected read for the key', () => read.should.include({ key: 'key', isProtected: true }));
    it('should deserialize the newer instance', () => read.instance!.balance.should.equal(3));
    it('should get a fresh session', () => new Set(context.fold.mock.calls.map(([request]) => request.SessionId)).size.should.equal(2));
    it('should still clean up both sessions', () => context.dehydrate.mock.calls.should.deep.equal(context.fold.mock.calls));
});

describe('when agreement checking fails transiently', () => {
    let read: DecisionRead<Account>;
    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        context.readModelDefinitions.mockRejectedValueOnce(new Error('connection lost'));
        const reads = context.reader();
        await reads.getDetached(Account, 'key').catch(() => {});
        read = await reads.getDetached(Account, 'key');
    });
    it('should allow the next read to succeed', () => read.isProtected.should.be.true);
});
