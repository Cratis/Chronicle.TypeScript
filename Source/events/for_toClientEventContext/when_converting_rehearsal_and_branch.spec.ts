// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { chai, describe, it } from 'vitest';
import { toClientEventContext } from '../toClientEventContext.js';
import type { WireEventContext } from '../WireEventContext.js';

chai.should();

function wireContext(scope: Partial<Pick<WireEventContext, 'Rehearsal' | 'Branch' | 'BranchName' | 'BranchId'>> = {}): WireEventContext {
    return {
        EventSourceId: 'source', SequenceNumber: 1n, EventSourceType: 'Default', EventStreamType: 'All', EventStreamId: 'Default',
        EventType: { Id: 'type', Generation: 1, Tombstone: false }, Occurred: { Value: '2025-01-01T00:00:00.000Z' },
        CorrelationId: undefined, Causation: [], CausedBy: undefined, Tags: [], Hash: '', ObservationState: 1, Subject: 'source',
        NamedTags: [], ...scope
    } as unknown as WireEventContext;
}

describe('when converting a context of an event appended in a rehearsal', () => {
    const context = toClientEventContext(wireContext({ Rehearsal: 'Staging', Branch: undefined }));
    it('should carry the rehearsal', () => context.rehearsal!.value.should.equal('Staging'));
    it('should carry no branch', () => chai.expect(context.branch).to.be.undefined);
});

describe('when converting a delivered context of an event appended in a branch', () => {
    const context = toClientEventContext(wireContext({ Rehearsal: 'Staging', Branch: { Name: 'Simulation', Id: 'simulation-1' } }));
    it('should carry the rehearsal the branch was started from', () => context.rehearsal!.value.should.equal('Staging'));
    it('should carry the branch', () => [context.branch!.name.value, context.branch!.id.value].should.deep.equal(['Simulation', 'simulation-1']));
});

describe('when converting a read context of an event appended in a branch', () => {
    const context = toClientEventContext(wireContext({ Rehearsal: '', BranchName: 'Simulation', BranchId: 'simulation-1' }));
    it('should carry no rehearsal', () => chai.expect(context.rehearsal).to.be.undefined);
    it('should carry the branch', () => [context.branch!.name.value, context.branch!.id.value].should.deep.equal(['Simulation', 'simulation-1']));
});

describe('when converting a context of an event appended in production', () => {
    const context = toClientEventContext(wireContext({ Rehearsal: '', BranchName: '', BranchId: '', Branch: undefined }));
    it('should leave out the rehearsal', () => Object.hasOwn(context, 'rehearsal').should.be.false);
    it('should leave out the branch', () => Object.hasOwn(context, 'branch').should.be.false);
});
