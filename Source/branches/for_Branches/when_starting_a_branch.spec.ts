// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { TimeSpanScale } from '@cratis/chronicle.contracts';
import { Guid } from '@cratis/fundamentals';
import { beforeEach, chai, describe, it } from 'vitest';
import { BranchLease } from '../BranchLease.js';
import { BranchNotFound } from '../BranchNotFound.js';
import { BranchStatus } from '../BranchStatus.js';
import type { IBranch } from '../IBranch.js';
import { InvalidBranchLease } from '../InvalidBranchLease.js';
import { InvalidRehearsalName } from '../InvalidRehearsalName.js';
import { a_branches } from './given/a_branches.fixture.js';

chai.should();

const fourHours = 4 * 60 * 60 * 1000;
const oneDay = 24 * 60 * 60 * 1000;

describe('when starting a branch of production', () => {
    let context: a_branches;
    let branch: IBranch;

    beforeEach(async () => {
        context = new a_branches();
        branch = await context.branches.start('Simulation', 'simulation-1', new BranchLease(fourHours, oneDay), { tags: ['pricing'] });
    });

    it('should start it from main', () => context.callsTo('startBranch')[0].Origin!.should.equal('Main'));
    it('should send the event store and namespace', () =>
        [context.callsTo('startBranch')[0].EventStore, context.callsTo('startBranch')[0].Namespace].should.deep.equal(['store', 'Default']));
    it('should send the name and identifier', () =>
        [context.callsTo('startBranch')[0].Name, context.callsTo('startBranch')[0].Id].should.deep.equal(['Simulation', 'simulation-1']));
    it('should send the tags', () => context.callsTo('startBranch')[0].Tags!.should.deep.equal(['pricing']));
    it('should send the lease duration in ticks', () =>
        context.callsTo('startBranch')[0].LeaseDuration!.should.deep.equal({ value: BigInt(fourHours) * 10_000n, scale: TimeSpanScale.TICKS }));
    it('should send the grace period in ticks', () =>
        context.callsTo('startBranch')[0].GracePeriod!.should.deep.equal({ value: BigInt(oneDay) * 10_000n, scale: TimeSpanScale.TICKS }));
    it('should read the branch back', () => context.callsTo('getBranch').should.have.lengthOf(1));
    it('should describe the started branch', () => [branch.name.value, branch.id.value, branch.status].should.deep.equal(['Simulation', 'simulation-1', BranchStatus.Active]));
    it('should describe the lease in milliseconds', () => [branch.lease.duration, branch.lease.gracePeriod].should.deep.equal([fourHours, oneDay]));
    it('should describe the fork point', () => branch.forkPoint.value.should.equal(42n));
    it('should describe the namespace it is addressed as', () => branch.namespace.value.should.equal('Default~main~abcdefghij'));
    it('should describe when the lease expires', () => branch.leaseExpires.toISOString().should.equal('2026-01-01T14:00:00.000Z'));
});

describe('when starting a branch of a rehearsal', () => {
    let context: a_branches;

    beforeEach(async () => {
        context = new a_branches();
        await context.branches.start('Simulation', Guid.parse('6b2c1f2e-3a4d-4c5e-8f9a-0b1c2d3e4f5a'), new BranchLease(fourHours, oneDay), { rehearsal: 'Staging' });
    });

    it('should start it from the rehearsal', () => context.callsTo('startBranch')[0].Origin!.should.equal('Staging'));
    it('should send a guid identifier as a string', () => context.callsTo('startBranch')[0].Id!.should.equal('6b2c1f2e-3a4d-4c5e-8f9a-0b1c2d3e4f5a'));
    it('should send no tags', () => context.callsTo('startBranch')[0].Tags!.should.deep.equal([]));
});

describe('when starting a branch without a usable lease', () => {
    let context: a_branches;
    let missing: unknown;
    let empty: unknown;
    let withoutGrace: unknown;

    beforeEach(async () => {
        context = new a_branches();
        missing = await context.branches.start('Simulation', 'simulation-1', undefined as unknown as BranchLease).catch((error: unknown) => error);
        empty = await context.branches.start('Simulation', 'simulation-1', new BranchLease(0, oneDay)).catch((error: unknown) => error);
        withoutGrace = await context.branches.start('Simulation', 'simulation-1', new BranchLease(fourHours, Number.NaN)).catch((error: unknown) => error);
    });

    it('should refuse a missing lease', () => missing.should.be.instanceOf(InvalidBranchLease));
    it('should refuse a lease without a duration', () => empty.should.be.instanceOf(InvalidBranchLease));
    it('should refuse a lease without a grace period', () => withoutGrace.should.be.instanceOf(InvalidBranchLease));
    it('should not reach the kernel', () => context.calls.should.have.lengthOf(0));
});

describe('when starting a branch of a rehearsal with an invalid name', () => {
    let context: a_branches;
    let error: unknown;

    beforeEach(async () => {
        context = new a_branches();
        error = await context.branches.start('Simulation', 'simulation-1', new BranchLease(fourHours, oneDay), { rehearsal: 'Production' })
            .catch((caught: unknown) => caught);
    });

    it('should refuse the rehearsal name', () => error.should.be.instanceOf(InvalidRehearsalName));
    it('should not reach the kernel', () => context.calls.should.have.lengthOf(0));
});

describe('when starting a branch the kernel cannot read back', () => {
    let error: unknown;

    beforeEach(async () => {
        const context = new a_branches();
        context.branch = undefined;
        error = await context.branches.start('Simulation', 'simulation-1', new BranchLease(fourHours, oneDay)).catch((caught: unknown) => caught);
    });

    it('should report the branch as not found', () => error.should.be.instanceOf(BranchNotFound));
});
