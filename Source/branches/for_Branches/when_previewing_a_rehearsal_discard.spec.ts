// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClientError, Status } from 'nice-grpc';
import { beforeEach, chai, describe, it } from 'vitest';
import type { RehearsalDiscardResult } from '../RehearsalDiscardResult.js';
import { RehearsalDiscardNotSupported } from '../RehearsalDiscardNotSupported.js';
import { a_branches } from './given/a_branches.fixture.js';

chai.should();

describe('when previewing a rehearsal discard', () => {
    let context: a_branches;
    let result: RehearsalDiscardResult;

    beforeEach(async () => {
        context = new a_branches();
        result = await context.branches.discardRehearsal('Staging', true);
    });

    it('should ask the kernel for a dry run of the rehearsal', () => context.callsTo('discardRehearsal').should.deep.equal([{
        EventStore: 'store', Namespace: 'Default', Rehearsal: 'Staging', DryRun: true
    }]));
    it('should return the targets the discard would remove', () => result.should.deep.equal({
        scopedNamespace: 'Default~staging', eventStoreDatabase: undefined, readModelContainers: ['accounts', 'orders']
    }));
});

describe('when discarding a rehearsal for real', () => {
    let context: a_branches;
    let errors: unknown[];

    beforeEach(async () => {
        context = new a_branches();
        errors = await Promise.all([
            context.branches.discardRehearsal('Staging').catch((error: unknown) => error),
            context.branches.discardRehearsal('Staging', false).catch((error: unknown) => error)
        ]);
    });

    it('should refuse, because destructive discard is not available yet', () => errors.every(error => error instanceof RehearsalDiscardNotSupported).should.be.true);
    it('should not reach the kernel', () => context.calls.should.have.lengthOf(0));
});

describe('when previewing a rehearsal discard against a kernel without it', () => {
    let context: a_branches;
    let error: unknown;

    beforeEach(async () => {
        context = new a_branches();
        context.discardRehearsal = () => { throw new ClientError('/Branches/DiscardRehearsal', Status.UNIMPLEMENTED, 'unimplemented'); };
        error = await context.branches.discardRehearsal('Staging', true).catch((caught: unknown) => caught);
    });

    it('should report that the kernel does not support it', () => error!.should.be.instanceOf(RehearsalDiscardNotSupported));
});
