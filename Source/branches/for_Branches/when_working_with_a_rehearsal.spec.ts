// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import { InvalidRehearsalName } from '../InvalidRehearsalName.js';
import { RehearsalName } from '../RehearsalName.js';
import { a_branches } from './given/a_branches.fixture.js';

chai.should();

describe('when registering a rehearsal', () => {
    let context: a_branches;

    beforeEach(async () => {
        context = new a_branches();
        await context.branches.registerRehearsal('Staging');
        await context.branches.registerRehearsal(new RehearsalName('Partners'), true);
    });

    it('should register it by name', () => context.callsTo('registerRehearsal').map(request => request.Rehearsal).should.deep.equal(['Staging', 'Partners']));
    it('should not allow merging unless asked to', () => context.callsTo('registerRehearsal')[0].AllowMerge!.should.be.false);
    it('should allow merging when asked to', () => context.callsTo('registerRehearsal')[1].AllowMerge!.should.be.true);
});

describe('when working in a rehearsal', () => {
    let context: a_branches;

    beforeEach(async () => {
        context = new a_branches();
        await context.branches.forRehearsal('Staging');
    });

    it('should open the namespace of the rehearsal, lowercased', () => context.opened[0].namespace.should.equal('Default~staging'));
    it('should open it as a rehearsal, where every reactor runs', () => chai.expect(context.opened[0].branch).to.be.undefined);
});

describe('when merging a rehearsal', () => {
    let context: a_branches;

    beforeEach(async () => {
        context = new a_branches();
        await context.branches.mergeRehearsal('Staging', [7n]);
    });

    it('should merge the rehearsal by name', () => context.callsTo('mergeRehearsal')[0].Rehearsal!.should.equal('Staging'));
    it('should merge the selected events', () => context.callsTo('mergeRehearsal')[0].SequenceNumbers!.should.deep.equal([7n]));
});

describe('when using a rehearsal name that is not valid', () => {
    let context: a_branches;
    let errors: unknown[];

    beforeEach(async () => {
        context = new a_branches();
        errors = await Promise.all([
            context.branches.registerRehearsal('Main').catch((error: unknown) => error),
            context.branches.forRehearsal('2nd').catch((error: unknown) => error),
            context.branches.mergeRehearsal('production').catch((error: unknown) => error),
            context.branches.discardRehearsal('Main', true).catch((error: unknown) => error)
        ]);
    });

    it('should refuse every one', () => errors.every(error => error instanceof InvalidRehearsalName).should.be.true);
    it('should not reach the kernel', () => context.calls.should.have.lengthOf(0));
    it('should not open an event store', () => context.opened.should.have.lengthOf(0));
});
