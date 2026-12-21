// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';
import { createLogger } from '../logging/createLogger.js';
import { runInBackgroundContext } from '../telemetry/runInBackgroundContext.js';
import { OccurrenceAttempt, type OccurrenceActivation } from './OccurrenceAttempt.js';
import type { OccurrenceDeliveryEnvironment } from './OccurrenceDeliveryEnvironment.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';
import { OccurrenceWorker } from './OccurrenceWorker.js';

/** @internal A trigger and the handler type that receives its occurrences. */
export interface OccurrenceHandlerBinding {
    readonly trigger: string;
    readonly triggerType: Constructor;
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
    private readonly _unsubscribe: (() => void)[];

    /**
     * Creates the workers of an event store namespace.
     * @param _lifecycle - The connection lifecycle that ends sessions.
     * @param _environment - Resolves the delivery environment of a new session; the client of the current connection is used, not an earlier one.
     * @param scope - The scope occurrences are claimed in, or the namespace for a namespace-bound worker.
     * @param _bindings - Resolves the handled triggers.
     * @param _activation - Activates handlers, when the client supplies an activator.
     */
    constructor(
        private readonly _lifecycle: Pick<ConnectionLifecycle, 'onOwnerDisconnected' | 'onOwnerFailed' | 'failure'>,
        private readonly _environment: () => OccurrenceDeliveryEnvironment | undefined,
        scope: OccurrenceDeliveryScope | string,
        private readonly _bindings: () => readonly OccurrenceHandlerBinding[],
        private readonly _activation?: OccurrenceActivation
    ) {
        this._scope = typeof scope === 'string' ? { applicationScope: false, namespace: scope } : scope;
        this._unsubscribe = [
            _lifecycle.onOwnerDisconnected(this, async owner => owner.end()),
            // Recovery has stopped: nothing will start another session.
            _lifecycle.onOwnerFailed(this, async owner => owner.dispose())
        ];
    }

    /** Starts the workers for a new session. Does nothing when a session is already live or the workers are disposed. */
    async start(): Promise<void> {
        if (this._disposed || this._lifecycle.failure) return;
        const previous = this._session;
        if (previous && !previous.controller.signal.aborted) return;
        await previous?.finished;
        if (this._disposed || this._lifecycle.failure || (this._session && this._session !== previous)) return;
        const bindings = this._bindings();
        const environment = this._environment();
        if (bindings.length === 0 || !environment) return;
        const controller = new AbortController();
        const workers = bindings.map(({ trigger, triggerType, handler }) => new OccurrenceWorker(environment, trigger, this._scope,
            new OccurrenceAttempt(environment, this._scope, triggerType, handler, this._activation)));
        const logger = createLogger('@cratis/chronicle/occurrences', environment.logger);
        const finished = runInBackgroundContext(() => Promise.all(workers.map(worker => worker.run(controller.signal)))
            .then(() => undefined, error => logger.error('Occurrence worker stopped unexpectedly', { error })));
        this._session = { controller, finished };
    }

    /** Stops the workers permanently, without waiting for running handlers. */
    dispose(): void {
        this._disposed = true;
        this._unsubscribe.forEach(unsubscribe => unsubscribe());
        this.end();
    }

    private end(): void {
        this._session?.controller.abort();
    }
}
