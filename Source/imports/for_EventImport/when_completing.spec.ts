// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ImportProgressResponse, ImportState as ContractsImportState } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { beforeEach, chai, describe, it } from 'vitest';
import { ChronicleCallFailed } from '../../connection/callResults.js';
import type { ImportResult } from '../ImportResult.js';
import { ImportState } from '../ImportState.js';
import { a_kernel_import_session, numberedEvents } from './given/a_kernel_import_session.js';

chai.should();

describe('when completing an import that commits', () => {
    let kernel: a_kernel_import_session;
    let result: ImportResult;
    beforeEach(async () => {
        kernel = new a_kernel_import_session();
        kernel.reads = [
            { State: ContractsImportState.Validating },
            { State: ContractsImportState.Committing, EventsStaged: 3n, EventsCommitted: 1n },
            { State: ContractsImportState.Completed, EventsStaged: 3n, EventsCommitted: 3n, FirstSequenceNumber: 10n, LastSequenceNumber: 12n }
        ];
        const session = kernel.session();
        await session.add(numberedEvents(3));
        result = await session.complete();
    });

    it('should wait until the commit is done', () => kernel.readCount.should.equal(3));
    it('should be a success', () => result.isSuccess.should.be.true);
    it('should report the events committed', () => result.eventsCommitted.should.equal(3));
    it('should report the first sequence number', () => result.firstSequenceNumber!.value.should.equal(10n));
    it('should report the last sequence number', () => result.lastSequenceNumber!.value.should.equal(12n));
    it('should carry the identifier of the import', () => result.importId.toString().should.equal(kernel.importId.toString()));
});

describe('when completing an import with invalid events', () => {
    let result: ImportResult;
    beforeEach(async () => {
        const kernel = new a_kernel_import_session();
        kernel.reads = [{
            State: ContractsImportState.Failed, EventsStaged: 2n, RejectedCount: 1n, FailureReason: 'One event was rejected',
            Rejections: [{ Index: 1n, EventType: 'numbered', Reasons: ['number must be positive'] }]
        }];
        const session = kernel.session();
        await session.add(numberedEvents(2));
        result = await session.complete();
    });

    it('should not be a success', () => result.isSuccess.should.be.false);
    it('should be failed', () => result.state.should.equal(ImportState.Failed));
    it('should commit nothing', () => result.eventsCommitted.should.equal(0));
    it('should report no sequence numbers', () => (result.firstSequenceNumber === undefined).should.be.true);
    it('should report the rejected event by its index', () =>
        result.rejections.should.deep.equal([{ index: 1, eventType: 'numbered', reasons: ['number must be positive'] }]));
    it('should report how many were rejected', () => result.rejectedCount.should.equal(1));
    it('should report why it failed', () => result.failureReason!.should.equal('One event was rejected'));
});

describe('when completing an import without waiting for the commit', () => {
    let kernel: a_kernel_import_session;
    let result: ImportResult;
    beforeEach(async () => {
        kernel = new a_kernel_import_session();
        kernel.reads = [{ State: ContractsImportState.Committing }, { State: ContractsImportState.Completed }];
        const session = kernel.session({ options: { waitForCommit: false } });
        await session.add(numberedEvents(1));
        result = await session.complete();
    });

    it('should read the import once', () => kernel.readCount.should.equal(1));
    it('should report the state it read', () => result.state.should.equal(ImportState.Committing));
});

describe('when completing an import and the first progress read is refused', () => {
    let kernel: a_kernel_import_session;
    let result: ImportResult;
    beforeEach(async () => {
        kernel = new a_kernel_import_session();
        kernel.reads = [
            { State: ContractsImportState.Completed, EventsCommitted: 1n },
            { State: ContractsImportState.Completed, EventsCommitted: 3n }
        ];
        kernel.answerRead = () => kernel.readCount === 1 ? { ExceptionMessages: ['Read unavailable'] } : {};
        result = await kernel.session().complete();
    });

    it('should report the completed import with its commit count', () =>
        result.should.include({ state: ImportState.Completed, eventsCommitted: 3 }));

    it('should read the progress again after the refusal', () => kernel.readCount.should.equal(2));
});

describe('when completing an import without permission to read its progress', () => {
    it.each([
        ['authorization denied', { IsAuthorized: false }],
        ['authorization failure reason', { AuthorizationFailureReason: 'Read not permitted' }]
    ] as const)('should reject with ChronicleCallFailed for %s', async (_kind, refusal) => {
        const kernel = new a_kernel_import_session();
        kernel.answerRead = () => refusal;
        const error = await kernel.session().complete(AbortSignal.timeout(100)).catch(caught => caught);
        error.should.be.instanceOf(ChronicleCallFailed);
    });
});

describe('when completing an import that no longer exists', () => {
    it.each([
        ['absent data', undefined],
        ['absent import id', ImportProgressResponse.fromPartial({})],
        ['empty import id', ImportProgressResponse.fromPartial({ ImportId: { lo: 0n, hi: 0n } })]
    ] as const)('should return a failed result without counts or sequence numbers for %s', async (_kind, Data) => {
        const kernel = new a_kernel_import_session();
        kernel.answerRead = () => ({ Data });
        const result = await kernel.session().complete(AbortSignal.timeout(100));
        ({ ...result, firstSequenceNumber: result.firstSequenceNumber, lastSequenceNumber: result.lastSequenceNumber }).should.deep.equal({
            importId: kernel.importId,
            state: ImportState.Failed,
            eventsStaged: 0,
            eventsCommitted: 0,
            alreadyAppended: 0,
            firstSequenceNumber: undefined,
            lastSequenceNumber: undefined,
            rejectedCount: 0,
            rejections: [],
            failureReason: `Import '${kernel.importId}' does not exist.`,
            isSuccess: false
        });
    });
});

describe('when completing without waiting and the progress read is refused', () => {
    it.each<[string, ReturnType<a_kernel_import_session['answerRead']>]>([
        ['a read failure', { ExceptionMessages: ['Read unavailable'] }],
        ['an authorization failure', { IsAuthorized: false }]
    ])('should return the completion state after %s', async (_kind, refusal) => {
        const kernel = new a_kernel_import_session();
        kernel.answerRead = () => refusal;
        const result = await kernel.session({ options: { waitForCommit: false } }).complete(AbortSignal.timeout(100));
        result.state.should.equal(ImportState.Validating);
    });
});

describe('when the completion reports an error and the progress read is not permitted', () => {
    let result: ImportResult;
    beforeEach(async () => {
        const kernel = new a_kernel_import_session();
        kernel.completion = { State: ContractsImportState.Failed, Error: 'Staging closed before all chunks arrived' };
        kernel.answerRead = () => ({ IsAuthorized: false });
        result = await kernel.session().complete();
    });

    it('should return the state and reason from the completion', () =>
        result.should.include({ state: ImportState.Failed, failureReason: 'Staging closed before all chunks arrived' }));
});

describe('when completing an import and the progress read has a transport error', () => {
    it('should reject with the transport error instead of retrying', async () => {
        const kernel = new a_kernel_import_session();
        const transportError = new ClientError('/Imports/GetImport', Status.UNAVAILABLE, 'connection reset');
        kernel.answerRead = () => {
            if (kernel.readCount === 1) throw transportError;
            return {};
        };
        const error = await kernel.session().complete().catch(caught => caught);
        error.should.equal(transportError);
    });
});
