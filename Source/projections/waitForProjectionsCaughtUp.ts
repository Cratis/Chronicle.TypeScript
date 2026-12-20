// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ObserversClient, WaitForObserversCaughtUpRequest } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { toClientFailedPartition } from '../observation/toClientFailedPartition.js';
import { KernelDoesNotSupportCaughtUpWait } from './KernelDoesNotSupportCaughtUpWait.js';
import type { ProjectionCaughtUpResult } from './ProjectionCaughtUpResult.js';
import type { WaitTillCaughtUpOptions } from './WaitTillCaughtUpOptions.js';

/** The observer service operation the wait uses. */
export type CaughtUpWaitService = Pick<ObserversClient, 'waitForCaughtUp'>;

/** A projection to wait for and the event sequence it reads from. */
export interface CaughtUpTarget {
    readonly id: string;
    readonly eventSequenceId: string;
}

const defaultTimeoutMs = 5000;
const clientGraceMs = 200;
const maxClientTimerMs = 2_147_483_647;

/**
 * Waits for projections to catch up, checking each event sequence separately so projections on one sequence share
 * a snapshot. Mirrors the .NET ProjectionCaughtUpExtensions.WaitTillCaughtUp.
 * @param observers - The observer service.
 * @param eventStore - The event store name.
 * @param namespace - The namespace name.
 * @param targets - The projections to wait for.
 * @param options - Timeout and abort options.
 * @returns The combined result.
 * @throws {@link KernelDoesNotSupportCaughtUpWait} when the kernel does not serve the wait.
 */
export async function waitForProjectionsCaughtUp(
    observers: CaughtUpWaitService,
    eventStore: string,
    namespace: string,
    targets: readonly CaughtUpTarget[],
    options: WaitTillCaughtUpOptions = {}
): Promise<ProjectionCaughtUpResult> {
    const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
    if (Number.isNaN(timeoutMs) || timeoutMs < 0) throw new RangeError('The timeout must be zero, positive or Infinity.');

    const groups = new Map<string, Set<string>>();
    for (const target of targets) {
        const ids = groups.get(target.eventSequenceId) ?? new Set<string>();
        ids.add(target.id);
        groups.set(target.eventSequenceId, ids);
    }

    // When one sequence fails the whole wait fails, so the other sequences stop waiting instead of running to their deadline.
    const siblings = new AbortController();
    const signal = options.signal ? AbortSignal.any([options.signal, siblings.signal]) : siblings.signal;
    const results = await Promise.all([...groups].map(([eventSequenceId, ids]) => waitForSequence(observers, {
        EventStore: eventStore,
        Namespace: namespace,
        EventSequenceId: eventSequenceId,
        ObserverIds: [...ids],
        TimeoutMilliseconds: timeoutMs === Infinity ? 0n : BigInt(Math.max(1, Math.floor(timeoutMs)))
    }, timeoutMs, signal).catch((error: unknown) => {
        siblings.abort(error);
        throw error;
    })));

    return {
        isCaughtUp: results.every(result => result.isCaughtUp),
        timedOut: results.some(result => result.timedOut),
        failedPartitions: results.flatMap(result => result.failedPartitions),
        outstandingProjections: results.flatMap(result => result.outstandingProjections)
    };
}

async function waitForSequence(
    observers: CaughtUpWaitService,
    request: WaitForObserversCaughtUpRequest,
    timeoutMs: number,
    signal: AbortSignal | undefined
): Promise<ProjectionCaughtUpResult> {
    const deadline = new AbortController();
    const cancelDeadline = startDeadline(timeoutMs + clientGraceMs, () => deadline.abort());
    const combined = signal ? AbortSignal.any([signal, deadline.signal]) : deadline.signal;
    try {
        const response = await observers.waitForCaughtUp(request, { signal: combined });
        return {
            isCaughtUp: response.IsSuccess,
            timedOut: response.TimedOut,
            failedPartitions: (response.FailedPartitions ?? []).map(failedPartition => toClientFailedPartition(failedPartition)),
            outstandingProjections: response.OutstandingObservers ?? []
        };
    } catch (error) {
        if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new KernelDoesNotSupportCaughtUpWait({ cause: error });
        if (signal?.aborted) throw signal.reason ?? error;
        if (deadline.signal.aborted) return { isCaughtUp: false, timedOut: true, failedPartitions: [], outstandingProjections: [] };
        throw error;
    } finally {
        cancelDeadline();
    }
}

/**
 * Calls `onElapsed` once `delayMs` has passed, re-arming bounded timers because Node fires a longer one immediately.
 * An infinite delay never elapses.
 * @returns A function that stops the pending timer.
 */
function startDeadline(delayMs: number, onElapsed: () => void): () => void {
    if (delayMs === Infinity) return () => undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (remainingMs: number): void => {
        const chunkMs = Math.min(remainingMs, maxClientTimerMs);
        timer = setTimeout(() => {
            timer = undefined;
            if (remainingMs > chunkMs) arm(remainingMs - chunkMs);
            else onElapsed();
        }, chunkMs);
    };
    arm(delayMs);
    return () => {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
    };
}
