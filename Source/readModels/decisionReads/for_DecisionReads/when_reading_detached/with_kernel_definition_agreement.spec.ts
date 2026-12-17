// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ProjectionDefinition } from '@cratis/chronicle.contracts';
import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { DecisionReadRefusalReason as Reason, type DecisionRead, type DecisionReadRefused } from '../../index.js';
import { maxWaitForMissingDefinitions } from '../../checkDecisionReadAgreement.js';
import { Account, decisionReadsContext } from '../given/decision_reads.fixture.js';

chai.should();

describe.each([
    { models: 0, projections: 1, detail: "read-model definition 'Account' is missing", waits: true },
    { models: 1, projections: 0, detail: "projection definition 'Account' is missing", waits: true },
    { models: 2, projections: 1, detail: 'multiple read-model definitions', waits: false },
    { models: 1, projections: 2, detail: 'multiple projection definitions', waits: false },
    { models: 2, projections: 0, detail: 'multiple read-model definitions', waits: false }
])('when the kernel lists $models read-model and $projections projection definitions', ({ models, projections, detail, waits }) => {
    let context: ReturnType<typeof decisionReadsContext>;
    let failure: DecisionReadRefused;
    let elapsed: number;

    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        context.readModelDefinitions.mockResolvedValue({ ReadModels: Array(models).fill(context.models.get('Account')) });
        context.projectionDefinitions.mockResolvedValue({ items: Array(projections).fill(context.definitions.get('Account')) });
        vi.useFakeTimers();
        const started = Date.now();
        const pending = context.reader().getDetached(Account, 'key').catch(error => error);
        await vi.runAllTimersAsync();
        failure = await pending;
        elapsed = Date.now() - started;
    });
    afterEach(() => vi.useRealTimers());

    it('should refuse the read as a definition mismatch', () => failure.reason.should.equal(Reason.DefinitionMismatch));
    it('should identify the missing or duplicated definition', () => failure.message.should.include(detail));
    it('should not fold the model', () => context.fold.mock.calls.should.be.empty);
    if (waits) {
        it('should wait for the definition until one deadline and no longer', () =>
            (elapsed >= maxWaitForMissingDefinitions && elapsed < maxWaitForMissingDefinitions + 1000).should.be.true);
        it('should list the kernel definitions more than twice', () => (context.projectionDefinitions.mock.calls.length > 2).should.be.true);
    } else {
        it('should not wait for a definition', () => elapsed.should.be.lessThan(1000));
        it('should list the kernel definitions twice', () => context.projectionDefinitions.mock.calls.length.should.equal(2));
    }
    it('should bound each kernel listing with a deadline signal', () =>
        [...context.readModelDefinitions.mock.calls, ...context.projectionDefinitions.mock.calls]
            .every(call => ((call as unknown[])[1] as { signal?: unknown } | undefined)?.signal instanceof AbortSignal).should.be.true);
});

describe('when the wall clock moves back while a definition is missing', () => {
    let failure: DecisionReadRefused;
    let elapsed: number;

    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        vi.useFakeTimers();
        context.projectionDefinitions.mockImplementationOnce(async () => {
            vi.setSystemTime(Date.now() - 30_000);
            return { items: [] };
        }).mockResolvedValue({ items: [] });
        const started = performance.now();
        const pending = context.reader().getDetached(Account, 'key').catch(error => error);
        await vi.runAllTimersAsync();
        failure = await pending;
        elapsed = performance.now() - started;
    });
    afterEach(() => vi.useRealTimers());

    it('should refuse the read naming the missing definition', () => failure.message.should.include("projection definition 'Account' is missing"));
    it('should still refuse within one deadline', () => elapsed.should.be.lessThan(maxWaitForMissingDefinitions + 1000));
});

describe('when a kernel listing outlasts the deadline', () => {
    let failure: DecisionReadRefused;

    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        const deadline = new AbortController();
        vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
        context.readModelDefinitions.mockImplementation(async () => {
            deadline.abort();
            throw new Error('Deadline exceeded');
        });
        failure = await context.reader().getDetached(Account, 'key').catch(error => error);
    });
    afterEach(() => vi.restoreAllMocks());

    it('should refuse the read naming the deadline', () => failure.message.should.include(`did not list the definitions within ${maxWaitForMissingDefinitions} ms`));
});

describe('when the kernel projection uses a different sequence and key routing', () => {
    let failure: DecisionReadRefused;

    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        const definition = context.definitions.get('Account')!;
        const [from] = definition.From;
        context.definitions.set('Account', {
            ...definition, EventSequenceId: '', All: { ...definition.All!, Key: '$event.eventKey' },
            From: [{ ...from, Value: { ...from.Value!, ParentKey: '$event.parentKey' } }]
        });
        failure = await context.reader().getDetached(Account, 'key').catch(error => error);
    });

    it('should diagnose the sequence and both key routing differences', () =>
        ['EventSequenceId', 'All.Key', 'From event types or key routing'].every(field => failure.message.includes(field)).should.be.true);
});

describe.each([false, true])('when a matching projection is decoded from protobuf (with an empty optional message: %s)', present => {
    let result: DecisionRead<Account> | DecisionReadRefused;

    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        const definition = context.definitions.get('Account')!;
        const [from] = definition.From;
        const kernel = ProjectionDefinition.fromPartial({
            ...definition,
            From: [{ ...from, Value: { ...from.Value, Key: '$eventSourceId', ParentKey: '' } }],
            ...(present ? { FromEventProperty: {} } : {})
        });
        context.definitions.set('Account', ProjectionDefinition.decode(ProjectionDefinition.encode(kernel).finish()));
        result = await context.reader().getDetached(Account, 'key').catch(error => error);
    });

    if (present) {
        it('should report a present FromEventProperty even when empty', () => (result as DecisionReadRefused).message.should.include('FromEventProperty'));
    } else {
        it('should protect the read with omitted defaults', () => (result as DecisionRead<Account>).isProtected.should.be.true);
    }
});

describe('when definitions arrive after the first kernel listing', () => {
    let read: DecisionRead<Account>;

    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        context.projectionDefinitions.mockResolvedValueOnce({ items: [] });
        read = await context.reader().getDetached(Account, 'key');
    });

    it('should use the matching definition on the second listing', () => read.isProtected.should.be.true);
});

describe('when the kernel has not applied the projection registration yet', () => {
    let read: DecisionRead<Account>;

    beforeEach(async () => {
        const context = decisionReadsContext();
        await context.projections.register();
        context.projectionDefinitions.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({ items: [] });
        vi.useFakeTimers();
        const pending = context.reader().getDetached(Account, 'key');
        await vi.runAllTimersAsync();
        read = await pending;
    });
    afterEach(() => vi.useRealTimers());

    it('should wait for the definition and protect the read', () => read.isProtected.should.be.true);
});
