// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ProjectionDefinition } from '@cratis/chronicle.contracts';
import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { DecisionReadRefusalReason as Reason, type DecisionRead, type DecisionReadRefused } from '../../index.js';
import { Account, decisionReadsContext } from '../given/decision_reads.fixture.js';

chai.should();

describe.each([
    { count: 0, kind: 'read-model', detail: "read-model definition 'Account' is missing", listings: 'more than two' },
    { count: 0, kind: 'projection', detail: "projection definition 'Account' is missing", listings: 'more than two' },
    { count: 2, kind: 'read-model', detail: 'multiple read-model definitions', listings: 'two' },
    { count: 2, kind: 'projection', detail: 'multiple projection definitions', listings: 'two' }
])('when the kernel lists $count matching $kind definitions', ({ count, kind, detail, listings }) => {
    let context: ReturnType<typeof decisionReadsContext>;
    let failure: DecisionReadRefused;

    beforeEach(async () => {
        context = decisionReadsContext();
        await context.projections.register();
        if (kind === 'read-model') {
            context.readModelDefinitions.mockResolvedValue({ ReadModels: Array(count).fill(context.models.get('Account')) });
        } else {
            context.projectionDefinitions.mockResolvedValue({ items: Array(count).fill(context.definitions.get('Account')) });
        }
        vi.useFakeTimers();
        const pending = context.reader().getDetached(Account, 'key').catch(error => error);
        await vi.runAllTimersAsync();
        failure = await pending;
    });
    afterEach(() => vi.useRealTimers());

    it('should refuse the read as a definition mismatch', () => failure.reason.should.equal(Reason.DefinitionMismatch));
    it('should identify the missing or duplicated definition', () => failure.message.should.include(detail));
    it('should not fold the model', () => context.fold.mock.calls.should.be.empty);
    it(`should list the kernel definitions ${listings} times`, () =>
        (listings === 'two' ? context.projectionDefinitions.mock.calls.length === 2 : context.projectionDefinitions.mock.calls.length > 2).should.be.true);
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
