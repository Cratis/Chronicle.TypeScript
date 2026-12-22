// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { QueryResultIEnumerableOccurrenceSnapshotResponse } from '@cratis/chronicle.contracts';
import { ensureCommandResponse, ensureQuerySuccess } from '../connection/callResults.js';
import { createLogger } from '../logging/createLogger.js';
import { runInBackgroundContext } from '../telemetry/runInBackgroundContext.js';
import { OccurrenceAttempt } from './OccurrenceAttempt.js';
import { leaseSeconds } from './OccurrenceAttemptLifetime.js';
import type { OccurrenceDeliveryEnvironment } from './OccurrenceDeliveryEnvironment.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';
import { occurrenceDelay } from './occurrenceDelay.js';
import { OccurrencesNotSupported } from './OccurrencesNotSupported.js';
import { unlessAborted, abandoned } from './unlessAborted.js';

const retryDelay = 1000;

/** @internal Claims and runs the occurrences of one trigger in one delivery scope, one at a time. */
export class OccurrenceWorker {
    constructor(
        private readonly _environment: OccurrenceDeliveryEnvironment,
        private readonly _trigger: string,
        private readonly _scope: OccurrenceDeliveryScope,
        private readonly _attempt: OccurrenceAttempt
    ) {}

    /**
     * Delivers until the session ends. A failing observation or claim is logged and retried after a second.
     * @param session - Aborted when the connection session ends or the client is disposed.
     */
    async run(session: AbortSignal): Promise<void> {
        while (!session.aborted) {
            try {
                if (!await this.supported(session)) return;
                await this.observe(session);
            } catch (error) {
                if (session.aborted) return;
                createLogger('@cratis/chronicle/occurrences', this._environment.logger).warn('Occurrence worker failed', { trigger: this._trigger, error });
            }
            if (!await occurrenceDelay(retryDelay, session)) return;
        }
    }

    private async supported(session: AbortSignal): Promise<boolean> {
        const supported = await unlessAborted(this._environment.supported(), session);
        if (supported === abandoned) return false;
        if (!supported) throw new OccurrencesNotSupported();
        return true;
    }

    private async observe(session: AbortSignal): Promise<void> {
        // The wake signal: a one-slot flag, so any number of wakes while a handler runs mean one more claim round.
        const observation = new AbortController();
        const stop = () => observation.abort();
        session.addEventListener('abort', stop, { once: true });
        let woken = true; // Claim on attachment: a snapshot or reconnect must not need a new ingress notification.
        let wake: () => void = () => {};
        let failure: { error: unknown } | undefined;
        let ended = false;
        const signalWake = () => {
            woken = true;
            wake();
        };
        const watching = (async () => {
            try {
                const stream = this._environment.client.observeOccurrences({
                    EventStore: this._environment.eventStore,
                    Namespace: this._scope.namespace ?? '',
                    Trigger: this._trigger,
                    ApplicationScope: this._scope.applicationScope,
                    WakeOnly: true,
                    Limit: 0
                }, { signal: observation.signal });
                for await (const reply of stream as AsyncIterable<QueryResultIEnumerableOccurrenceSnapshotResponse>) {
                    ensureQuerySuccess('Occurrences.ObserveOccurrences', reply);
                    signalWake();
                }
            } catch (error) {
                if (!observation.signal.aborted) failure = { error };
            } finally {
                ended = true;
                wake();
            }
        })();
        try {
            while (!session.aborted) {
                if (failure) throw failure.error;
                if (ended) return;
                if (!woken) {
                    await new Promise<void>(resolve => { wake = resolve; if (woken || ended || failure) resolve(); });
                    continue;
                }
                woken = false;
                await this.drain(session);
            }
        } finally {
            session.removeEventListener('abort', stop);
            observation.abort();
            await watching;
        }
    }

    private async drain(session: AbortSignal): Promise<void> {
        while (!session.aborted) {
            const claimStarted = this._environment.clock.now();
            const result = await unlessAborted(this._environment.client.claimOccurrences({
                EventStore: this._environment.eventStore,
                Namespace: this._scope.namespace ?? '',
                ApplicationScope: this._scope.applicationScope,
                Trigger: this._trigger,
                WorkerId: this._environment.lifecycle.connectionId,
                LeaseSeconds: leaseSeconds,
                Max: 1
            }, { signal: session }), session);
            if (result === abandoned) return;
            const { Claims } = ensureCommandResponse('Occurrences.ClaimOccurrences', result);
            if (Claims.length === 0) return;
            for (const claim of Claims) {
                if (session.aborted) return;
                await runInBackgroundContext(() => this._attempt.run(claim, claimStarted, session));
            }
        }
    }
}
