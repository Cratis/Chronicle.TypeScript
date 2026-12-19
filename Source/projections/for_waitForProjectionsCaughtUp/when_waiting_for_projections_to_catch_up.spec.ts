// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { afterEach, beforeEach, chai, describe, it, vi } from 'vitest';
import { WaitForObserverCompletionResponse, type WaitForObserversCaughtUpRequest } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { KernelDoesNotSupportCaughtUpWait } from '../KernelDoesNotSupportCaughtUpWait.js';
import type { ProjectionCaughtUpResult } from '../ProjectionCaughtUpResult.js';
import { waitForProjectionsCaughtUp, type CaughtUpWaitService } from '../waitForProjectionsCaughtUp.js';

chai.should();

type Wait = (request: WaitForObserversCaughtUpRequest, options?: { signal?: AbortSignal }) => Promise<WaitForObserverCompletionResponse>;
const serviceWith = (wait: Wait) => ({ waitForCaughtUp: vi.fn(wait) });
const asService = (service: { waitForCaughtUp: unknown }) => service as unknown as CaughtUpWaitService;

const untilAborted: Wait = (_request, options) => new Promise((_resolve, reject) => {
    options?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
});

describe('when waiting for projections on two event sequences', () => {
    let service: ReturnType<typeof serviceWith>;
    let result: ProjectionCaughtUpResult;
    beforeEach(async () => {
        service = serviceWith(async request => WaitForObserverCompletionResponse.fromPartial(request.EventSequenceId === 'event-log'
            ? { IsSuccess: true }
            : { IsSuccess: false, TimedOut: true, OutstandingObservers: ['outbox-projection'] }));
        result = await waitForProjectionsCaughtUp(asService(service), 'store', 'tenant', [
            { id: 'a', eventSequenceId: 'event-log' },
            { id: 'b', eventSequenceId: 'event-log' },
            { id: 'a', eventSequenceId: 'event-log' },
            { id: 'outbox-projection', eventSequenceId: 'outbox' }
        ], { timeoutMs: 2500 });
    });

    it('should ask once per sequence with its distinct projections', () => {
        service.waitForCaughtUp.mock.calls.map(([request]) => request).should.deep.equal([
            { EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'event-log', ObserverIds: ['a', 'b'], TimeoutMilliseconds: 2500n },
            { EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'outbox', ObserverIds: ['outbox-projection'], TimeoutMilliseconds: 2500n }
        ]);
    });
    it('should not be caught up when one sequence is not', () => result.isCaughtUp.should.be.false);
    it('should report the timeout', () => result.timedOut.should.be.true);
    it('should report the outstanding projections', () => result.outstandingProjections.should.deep.equal(['outbox-projection']));
});

describe('when waiting with a boundary timeout', () => {
    const cases: [string, number, bigint][] = [
        ['zero checks once', 0, 1n],
        ['Infinity disables the deadline', Infinity, 0n],
        ['the client deadline would overflow', 2_147_483_448, 2_147_483_448n]
    ];
    for (const [reason, timeoutMs, wire] of cases) {
        it(`should send ${wire} when ${reason}`, async () => {
            const service = serviceWith(async () => WaitForObserverCompletionResponse.fromPartial({ IsSuccess: true }));
            await waitForProjectionsCaughtUp(asService(service), 'store', 'tenant', [{ id: 'a', eventSequenceId: 'event-log' }], { timeoutMs });
            service.waitForCaughtUp.mock.calls[0][0].TimeoutMilliseconds.should.equal(wire);
        });
    }

    it('should refuse a negative timeout without calling the kernel', async () => {
        const service = serviceWith(async () => WaitForObserverCompletionResponse.fromPartial({ IsSuccess: true }));
        const error = await waitForProjectionsCaughtUp(asService(service), 'store', 'tenant', [{ id: 'a', eventSequenceId: 'event-log' }], { timeoutMs: -1 })
            .catch(caught => caught);
        error.should.be.instanceOf(RangeError);
        service.waitForCaughtUp.should.not.have.been.called;
    });
});

describe('when the kernel does not serve the wait', () => {
    it('should say the kernel does not support it', async () => {
        const service = serviceWith(async () => { throw new ClientError('/WaitForCaughtUp', Status.UNIMPLEMENTED, 'no'); });
        const error = await waitForProjectionsCaughtUp(asService(service), 'store', 'tenant', [{ id: 'a', eventSequenceId: 'event-log' }])
            .catch(caught => caught);
        error.should.be.instanceOf(KernelDoesNotSupportCaughtUpWait);
    });
});

describe('when the server does not answer within the client deadline', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it.each([1000, 2_147_483_447])('should time out after %d ms plus the grace period', async timeoutMs => {
        const waiting = waitForProjectionsCaughtUp(asService(serviceWith(untilAborted)), 'store', 'tenant',
            [{ id: 'a', eventSequenceId: 'event-log' }], { timeoutMs });
        await vi.advanceTimersByTimeAsync(timeoutMs + 200);
        (await waiting).should.deep.equal({ isCaughtUp: false, timedOut: true, failedPartitions: [], outstandingProjections: [] });
    });
});

describe('when the timeout plus grace period exceeds the client timer range', () => {
    const timeoutMs = 2_147_483_448;
    const deadlineMs = timeoutMs + 200;
    const target = [{ id: 'a', eventSequenceId: 'event-log' }];
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('should still time out a silent kernel at the full deadline, neither early nor never', async () => {
        let settled = false;
        const waiting = waitForProjectionsCaughtUp(asService(serviceWith(untilAborted)), 'store', 'tenant', target, { timeoutMs })
            .finally(() => { settled = true; });

        await vi.advanceTimersByTimeAsync(deadlineMs - 1);
        settled.should.be.false;
        await vi.advanceTimersByTimeAsync(1);

        (await waiting).should.deep.equal({ isCaughtUp: false, timedOut: true, failedPartitions: [], outstandingProjections: [] });
        vi.getTimerCount().should.equal(0);
    });

    it('should use the kernel answer and leave no timer behind', async () => {
        const service = serviceWith(async () => WaitForObserverCompletionResponse.fromPartial({ TimedOut: true, OutstandingObservers: ['a'] }));
        const result = await waitForProjectionsCaughtUp(asService(service), 'store', 'tenant', target, { timeoutMs });

        result.outstandingProjections.should.deep.equal(['a']);
        vi.getTimerCount().should.equal(0);
    });

    it('should leave no timer behind when the caller aborts', async () => {
        const controller = new AbortController();
        const waiting = waitForProjectionsCaughtUp(asService(serviceWith(untilAborted)), 'store', 'tenant', target, { timeoutMs, signal: controller.signal });
        controller.abort(new Error('stopped'));
        await waiting.catch(() => undefined);
        vi.getTimerCount().should.equal(0);
    });

    it('should never time out the client when the timeout is Infinity', async () => {
        let settled = false;
        waitForProjectionsCaughtUp(asService(serviceWith(untilAborted)), 'store', 'tenant', target, { timeoutMs: Infinity })
            .finally(() => { settled = true; });
        vi.getTimerCount().should.equal(0);
        await vi.advanceTimersByTimeAsync(deadlineMs * 3);
        settled.should.be.false;
    });
});

describe('when one event sequence fails while another is still waiting', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('should reject with the failure and stop waiting on the other sequence', async () => {
        const failure = new ClientError('/WaitForCaughtUp', Status.INTERNAL, 'broken');
        let release: () => void = () => undefined;
        const failed = new Promise<void>(resolve => { release = resolve; });
        const signals: AbortSignal[] = [];
        const service = serviceWith(async (request, options) => {
            signals.push(options!.signal!);
            if (request.EventSequenceId === 'event-log') {
                await failed;
                throw failure;
            }
            return untilAborted(request, options);
        });

        const waiting = waitForProjectionsCaughtUp(asService(service), 'store', 'tenant', [
            { id: 'a', eventSequenceId: 'event-log' },
            { id: 'b', eventSequenceId: 'outbox' }
        ], { timeoutMs: 2_147_483_448 }).catch(caught => caught);
        release();

        (await waiting).should.equal(failure);
        signals.every(signal => signal.aborted).should.be.true;
        vi.getTimerCount().should.equal(0);
    });
});

describe('when the caller aborts the wait', () => {
    it('should reject with the abort reason', async () => {
        const controller = new AbortController();
        const reason = new Error('stopped');
        const waiting = waitForProjectionsCaughtUp(asService(serviceWith(untilAborted)), 'store', 'tenant',
            [{ id: 'a', eventSequenceId: 'event-log' }], { signal: controller.signal });
        controller.abort(reason);
        (await waiting.catch(caught => caught)).should.equal(reason);
    });
});
