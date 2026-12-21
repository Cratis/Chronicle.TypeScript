// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import { createLogger } from '../logging/createLogger.js';
import { runInBackgroundContext } from '../telemetry/runInBackgroundContext.js';
import { OccurrenceAttempt, type OccurrenceActivation } from './OccurrenceAttempt.js';
import type { OccurrenceDeliveryEnvironment } from './OccurrenceDeliveryEnvironment.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';
import { OccurrenceWorker } from './OccurrenceWorker.js';

/** @internal A trigger and the handler type that receives its occurrences. */
export interface OccurrenceHandlerBinding {
    readonly trigger: string;
    readonly handler: Constructor;
}

interface Session {
    readonly controller: AbortController;
    readonly finished: Promise<void>;
}

/**
 * @internal Runs one worker per handled trigger for the current connection session. A disconnect ends the session
 * without waiting for handlers; the next `start()` waits for the old session to finish before it claims again.
 */
export class OccurrenceWorkers {
    private readonly _scope: OccurrenceDeliveryScope;
    private _session?: Session;
    private _disposed = false;
    private readonly _unsubscribe: () => void;

    constructor(
        private readonly _environment: OccurrenceDeliveryEnvironment,
        namespace: string,
        private readonly _bindings: () => readonly OccurrenceHandlerBinding[],
        private readonly _activation?: OccurrenceActivation
    ) {
        this._scope = { applicationScope: false, namespace };
        this._unsubscribe = _environment.lifecycle.onOwnerDisconnected(this, async owner => owner.end());
    }

    /** Starts the workers for a new session. Does nothing when a session is already live or the workers are disposed. */
    async start(): Promise<void> {
        if (this._disposed) return;
        const previous = this._session;
        if (previous && !previous.controller.signal.aborted) return;
        await previous?.finished;
        if (this._disposed || (this._session && this._session !== previous)) return;
        const bindings = this._bindings();
        if (bindings.length === 0) return;
        const controller = new AbortController();
        const workers = bindings.map(({ trigger, handler }) => new OccurrenceWorker(this._environment, trigger, this._scope,
            new OccurrenceAttempt(this._environment, this._scope, handler, this._activation)));
        const logger = createLogger('@cratis/chronicle/occurrences', this._environment.logger);
        const finished = runInBackgroundContext(() => Promise.all(workers.map(worker => worker.run(controller.signal)))
            .then(() => undefined, error => logger.error('Occurrence worker stopped unexpectedly', { error })));
        this._session = { controller, finished };
    }

    /** Stops the workers permanently, without waiting for running handlers. */
    dispose(): void {
        this._disposed = true;
        this._unsubscribe();
        this.end();
    }

    private end(): void {
        this._session?.controller.abort();
    }
}
