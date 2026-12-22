// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { getEventListeners } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActivatedArtifact } from '../../artifacts/ActivatedArtifact.js';
import { OccurrenceAttempt } from '../OccurrenceAttempt.js';
import { TriggerNotValid } from '../TriggerNotValid.js';
import { a_delivery_kernel, aClaim } from '../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { OrderPlaced, aHandler, anEnvironment, scope } from '../for_OccurrenceWorkers/given/deliveries.js';

describe('when a claim or an activation goes wrong', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('should stop the watchdog and release the session listener for a claim it cannot decode', async () => {
        const kernel = new a_delivery_kernel();
        const session = new AbortController();

        await expect(new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, aHandler().type)
            .run(aClaim({ Kind: 99 }), performance.now(), session.signal)).rejects.toBeInstanceOf(TriggerNotValid);

        expect(vi.getTimerCount()).toBe(0);
        expect(getEventListeners(session.signal, 'abort')).toHaveLength(0);
        expect(kernel.calls).toEqual([]);
    });

    it('should dispose an activation that finishes after the session ended, without running the handler', async () => {
        const kernel = new a_delivery_kernel();
        const session = new AbortController();
        const handler = aHandler();
        const disposed = vi.fn();
        let finishActivation: (artifact: ActivatedArtifact<object>) => void = () => {};
        const activation = {
            activator: () => new Promise<ActivatedArtifact<object>>(resolve => { finishActivation = resolve; }),
            contextFor: () => ({}) as never
        };

        const run = new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, handler.type, activation).run(aClaim(), performance.now(), session.signal);
        await vi.advanceTimersByTimeAsync(0);
        session.abort();
        await run;
        // A completion that hangs, or fails the spec, must not keep the abandoned activation from being disposed.
        const complete = vi.fn(() => new Promise<void>(() => {}));
        finishActivation({ instance: new handler.type(), complete, dispose: disposed });
        await vi.advanceTimersByTimeAsync(0);

        expect(handler.received).toEqual([]);
        expect(complete).not.toHaveBeenCalled();
        expect(disposed).toHaveBeenCalledTimes(1);
        expect(kernel.calls).toEqual([]);
    });

    it('should not start the handler a deferred run releases after the session ended, and dispose without completing', async () => {
        const kernel = new a_delivery_kernel();
        const session = new AbortController();
        const handler = aHandler();
        const disposed = vi.fn();
        const complete = vi.fn();
        let releaseRun: () => void = () => {};
        const artifact: ActivatedArtifact<object> = {
            instance: new handler.type(),
            run: async callback => {
                await new Promise<void>(resolve => { releaseRun = resolve; });
                return callback();
            },
            complete,
            dispose: disposed
        };
        const activation = { activator: async () => artifact, contextFor: () => ({}) as never };

        const run = new OccurrenceAttempt(anEnvironment(kernel), scope, OrderPlaced, handler.type, activation).run(aClaim(), performance.now(), session.signal);
        await vi.advanceTimersByTimeAsync(0);
        session.abort();
        await run;
        releaseRun();
        await vi.advanceTimersByTimeAsync(0);

        expect(handler.received).toEqual([]);
        expect(complete).not.toHaveBeenCalled();
        expect(disposed).toHaveBeenCalledTimes(1);
        expect(kernel.calls).toEqual([]);
    });
});
