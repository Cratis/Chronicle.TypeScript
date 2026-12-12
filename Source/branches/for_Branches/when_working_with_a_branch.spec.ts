// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { BranchKind, BranchStatus as WireBranchStatus } from '@cratis/chronicle.contracts';
import { beforeEach, chai, describe, it } from 'vitest';
import { EventSequenceNumber } from '../../eventSequences/EventSequenceNumber.js';
import type { IEventStore } from '../../IEventStore.js';
import { BranchStatus } from '../BranchStatus.js';
import type { IBranch } from '../IBranch.js';
import { a_branches, branchInformation } from './given/a_branches.fixture.js';

chai.should();

describe('when renewing, merging and discarding a branch', () => {
    let context: a_branches;
    let renewed: IBranch;
    let merged: IBranch;
    let discarded: IBranch;

    beforeEach(async () => {
        context = new a_branches();
        const branch = (await context.branches.get('Simulation', 'simulation-1'))!;
        renewed = await branch.renew();
        context.branch = branchInformation({ Status: WireBranchStatus.Merged });
        merged = await branch.merge([new EventSequenceNumber(3n), 5n, 8]);
        context.branch = branchInformation({ Status: WireBranchStatus.Discarded });
        discarded = await branch.discard();
    });

    it('should renew the branch by its name and identifier', () =>
        [context.callsTo('renewBranch')[0].Name, context.callsTo('renewBranch')[0].Id].should.deep.equal(['Simulation', 'simulation-1']));
    it('should describe the renewed branch', () => renewed.status.should.equal(BranchStatus.Active));
    it('should merge the selected events', () => context.callsTo('mergeBranch')[0].SequenceNumbers!.should.deep.equal([3n, 5n, 8n]));
    it('should describe the merged branch', () => merged.status.should.equal(BranchStatus.Merged));
    it('should discard the branch by its name and identifier', () =>
        [context.callsTo('discardBranch')[0].Name, context.callsTo('discardBranch')[0].Id].should.deep.equal(['Simulation', 'simulation-1']));
    it('should describe the discarded branch', () => discarded.status.should.equal(BranchStatus.Discarded));
});

describe('when merging every event of a branch', () => {
    let context: a_branches;

    beforeEach(async () => {
        context = new a_branches();
        await (await context.branches.get('Simulation', 'simulation-1'))!.merge();
    });

    it('should send no sequence numbers', () => context.callsTo('mergeBranch')[0].SequenceNumbers!.should.deep.equal([]));
});

describe('when getting the event store of a branch', () => {
    let context: a_branches;
    let store: IEventStore;

    beforeEach(async () => {
        context = new a_branches();
        store = await (await context.branches.get('Simulation', 'simulation-1'))!.getEventStore();
    });

    it('should open the namespace the branch is addressed as', () => context.opened[0].namespace.should.equal('Default~main~abcdefghij'));
    it('should open it as the branch, so only the reactors that opted in run', () => context.opened[0].branch!.value.should.equal('Simulation'));
    it('should return the opened event store', () => store.should.equal(context.openedStore));
});

describe('when getting a branch that does not exist', () => {
    let branch: IBranch | undefined;

    beforeEach(async () => {
        const context = new a_branches();
        context.branch = undefined;
        branch = await context.branches.get('Simulation', 'unknown');
    });

    it('should return nothing', () => chai.expect(branch).to.be.undefined);
});

describe('when getting the open branches with a name', () => {
    let context: a_branches;
    let open: IBranch[];

    beforeEach(async () => {
        context = new a_branches();
        context.open = [
            branchInformation({ Id: 'simulation-1' }),
            branchInformation({ Name: 'Staging', Id: '', Kind: BranchKind.Rehearsal }),
            branchInformation({ Id: 'simulation-2', Status: WireBranchStatus.Expired })
        ];
        open = await context.branches.getOpen('Simulation');
    });

    it('should ask for the name', () => context.callsTo('getOpenBranches')[0].Name!.should.equal('Simulation'));
    it('should leave out rehearsals', () => open.map(branch => branch.id.value).should.deep.equal(['simulation-1', 'simulation-2']));
    it('should describe expired branches as expired', () => open[1].status.should.equal(BranchStatus.Expired));
});
