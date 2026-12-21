// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { OccurrenceKind, OccurrenceState } from '@cratis/chronicle.contracts';
import type { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';
import { ensureQuerySuccess } from '../connection/callResults.js';
import type { EventStore } from '../EventStore.js';
import { createLogger } from '../logging/createLogger.js';
import type { IChronicleLogger } from '../logging/IChronicleLogger.js';
import type { ActivationScope } from './ActivationScope.js';
import type { LifecycleScope } from './LifecycleScope.js';
import { lifecycleIdentity, requireActivationId, resolveActivationId } from './lifecycleIdentity.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';
import type { OccurrenceWorkers } from './OccurrenceWorkers.js';
import { observeLifecycle, recordLifecycle, requireLifecycleSupport } from './lifecycleRequests.js';
import type { OccurrencesConnection } from './Occurrences.js';
import { TriggerNotValid } from './TriggerNotValid.js';
import { unlessAborted } from './unlessAborted.js';

interface LifecycleOptions {
    readonly activationScope: ActivationScope;
    readonly activationId?: string;
    readonly lifecycleScope: LifecycleScope;
    readonly logger?: IChronicleLogger;
}

interface LifecycleDelivery {
    readonly hasShutdownHandler: boolean;
    workers(scope: OccurrenceDeliveryScope): OccurrenceWorkers | undefined;
}

/** @internal Coordinates startup and its delivery scopes across all namespace handles for one event store. */
export class OccurrenceLifecycle {
    private readonly _workers = new Map<string | undefined, OccurrenceWorkers>();
    private readonly _scopedStores = new Map<string, EventStore>();
    private readonly _unsubscribe: (() => void)[];
    private readonly _logger: ReturnType<typeof createLogger>;
    private _startup?: Promise<void>;
    private _shutdown?: Promise<void>;
    private _delivery?: LifecycleDelivery;
    private _session = new AbortController();
    private _disposed = false;

    constructor(private readonly _eventStore: string, private readonly _connection: OccurrencesConnection,
        lifecycle: ConnectionLifecycle, private readonly _options: LifecycleOptions) {
        this._logger = createLogger('@cratis/chronicle/occurrences', _options.logger);
        this._unsubscribe = [
            lifecycle.onOwnerDisconnected(this, async owner => owner.endSession()),
            lifecycle.onOwnerFailed(this, async (owner, error) => owner.dispose(error))
        ];
        if (lifecycle.failure) this.dispose(lifecycle.failure);
    }

    validate(): void {
        resolveActivationId(this._options.activationScope, this._options.activationId);
    }

    requireSupport(): Promise<void> {
        return requireLifecycleSupport(this._connection, this._session.signal, true);
    }

    async start(delivery: LifecycleDelivery): Promise<void> {
        if (this._disposed) return;
        const signal = this._session.signal;
        if (!this._startup) {
            const id = resolveActivationId(this._options.activationScope, this._options.activationId);
            this._startup = this.record(id, OccurrenceKind.Startup, signal).then(scopes => {
                signal.throwIfAborted();
                this._delivery = delivery;
                this.addScopes(scopes);
            }).catch((error: unknown) => {
                this._startup = undefined;
                throw error;
            });
        }
        await this._startup;
        if (!signal.aborted) await this.startWorkers();
    }

    scopedStore(namespace: string, create: () => EventStore): EventStore {
        let store = this._scopedStores.get(namespace);
        if (!store) this._scopedStores.set(namespace, store = create());
        return store;
    }

    async endActivation(id: string, caller: AbortSignal): Promise<void> {
        await this.end(requireActivationId(id), AbortSignal.any([this._session.signal, caller]));
    }

    async stopActivation(caller: AbortSignal): Promise<void> {
        const startup = this._startup;
        if (this._options.activationScope !== 'perProcess' || !startup) return;
        caller.throwIfAborted();
        this._shutdown ??= this.stopPerProcess(startup, AbortSignal.any([this._session.signal, caller]))
            .then(() => this.disposeDelivery())
            .catch((error: unknown) => {
                this._shutdown = undefined;
                throw error;
            });
        await unlessAborted(this._shutdown, caller);
        caller.throwIfAborted();
    }

    dispose(reason?: Error): void {
        if (this._disposed) return;
        this._disposed = true;
        this._session.abort(reason);
        for (const unsubscribe of this._unsubscribe) unsubscribe();
        this.disposeDelivery();
    }

    private disposeDelivery(): void {
        this._delivery = undefined;
        for (const worker of this._workers.values()) worker.dispose();
        this._workers.clear();
        for (const store of this._scopedStores.values()) store.disposeObservations();
        this._scopedStores.clear();
    }

    private endSession(): void {
        this._session.abort();
        if (!this._disposed) this._session = new AbortController();
    }

    private async stopPerProcess(startup: Promise<void>, signal: AbortSignal): Promise<void> {
        await unlessAborted(startup, signal);
        signal.throwIfAborted();
        const id = resolveActivationId('perProcess');
        const scopes = await this.end(id, signal);
        if (!this._delivery?.hasShutdownHandler) return;
        const observing = new AbortController();
        const observationSignal = AbortSignal.any([signal, observing.signal]);
        try {
            await Promise.all(scopes.map(scope => this.waitForShutdown(scope, id, observationSignal)));
        } finally {
            observing.abort();
        }
    }

    private async end(id: string, signal: AbortSignal): Promise<OccurrenceDeliveryScope[]> {
        const scopes = await this.record(id, OccurrenceKind.Shutdown, signal);
        signal.throwIfAborted();
        this.addScopes(scopes);
        await this.startWorkers();
        signal.throwIfAborted();
        return scopes;
    }

    private async record(id: string, kind: OccurrenceKind, signal: AbortSignal): Promise<OccurrenceDeliveryScope[]> {
        const allNamespaces = this._options.lifecycleScope === 'allNamespaces';
        const result = await recordLifecycle(this._connection, {
            EventStore: this._eventStore, ActivationId: id, Kind: kind, AllNamespaces: allNamespaces
        }, signal);
        return allNamespaces ? [...new Set(result.Namespaces ?? [])].map(namespace => ({ applicationScope: false, namespace })) : [{ applicationScope: true }];
    }

    private addScopes(scopes: OccurrenceDeliveryScope[]): void {
        for (const scope of scopes) {
            if (this._workers.has(scope.namespace)) continue;
            const worker = this._delivery?.workers(scope);
            if (worker) this._workers.set(scope.namespace, worker);
        }
    }

    private async startWorkers(): Promise<void> {
        await Promise.all([...this._workers.values()].map(worker => worker.start()));
    }

    private async waitForShutdown(scope: OccurrenceDeliveryScope, activationId: string, signal: AbortSignal): Promise<void> {
        const id = lifecycleIdentity('shutdown', activationId, scope.namespace);
        for await (const frame of observeLifecycle(this._connection, this._eventStore, scope, signal)) {
            signal.throwIfAborted();
            const snapshot = ensureQuerySuccess('Occurrences.ObserveOccurrences', frame);
            const state = snapshot?.find(item => item.Id === id)?.State;
            if (state !== OccurrenceState.Completed && state !== OccurrenceState.Quarantined && state !== OccurrenceState.Skipped) continue;

            const fields = { eventStore: this._eventStore, namespace: scope.namespace, occurrenceId: id, state: OccurrenceState[state] };
            if (state === OccurrenceState.Completed) this._logger.debug('Shutdown occurrence completed', fields);
            else this._logger.warn('Shutdown occurrence ended without completing', fields);
            return;
        }
        signal.throwIfAborted();
        throw new TriggerNotValid('The kernel stopped observing the shutdown before it completed.');
    }
}
