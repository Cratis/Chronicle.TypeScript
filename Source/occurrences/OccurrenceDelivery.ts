// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ClientArtifactsActivator } from '../artifacts/ClientArtifactsActivator.js';
import { ArtifactDelivery } from '../artifacts/ArtifactDelivery.js';
import { ArtifactKind } from '../artifacts/ArtifactKind.js';
import type { ConnectionLifecycle } from '../connection/ConnectionLifecycle.js';
import type { IEventStore } from '../IEventStore.js';
import type { IChronicleLogger } from '../logging/IChronicleLogger.js';
import type { IReadModels } from '../readModels/IReadModels.js';
import type { OccurrenceActivation } from './OccurrenceAttempt.js';
import { deliveryClientOf } from './OccurrenceDeliveryClient.js';
import type { OccurrenceDeliveryEnvironment } from './OccurrenceDeliveryEnvironment.js';
import { OccurrencesNotSupported } from './OccurrencesNotSupported.js';
import { OccurrenceWorkers } from './OccurrenceWorkers.js';
import { occurrencesCapability, type OccurrencesConnection } from './Occurrences.js';
import { isLifecycleTrigger, type TriggerRegistry } from './TriggerRegistry.js';
import type { OccurrenceDeliveryScope } from './OccurrenceDeliveryScope.js';

/** @internal What the event store supplies so discovered handlers receive their occurrences. */
export interface OccurrenceDeliveryHost {
    readonly lifecycle: ConnectionLifecycle;
    readonly logger?: IChronicleLogger;
    readonly activator?: ClientArtifactsActivator;
    /** Whether this process hosts handlers; a short-lived process registers triggers only. */
    enabled(): boolean;
    /** The store the handlers belong to, for activation. */
    store(): { readonly eventStore: IEventStore; readonly readModels: IReadModels };
}

/** @internal Delivers claimed occurrences to the discovered handlers of one event store namespace. */
export class OccurrenceDelivery {
    private _workers?: OccurrenceWorkers;
    private _disposed = false;

    constructor(
        private readonly _eventStore: string,
        private readonly _namespace: string,
        private readonly _connection: OccurrencesConnection & { hasKernelCapability(capability: string): Promise<boolean> },
        private readonly _triggers: TriggerRegistry,
        private readonly _host: OccurrenceDeliveryHost | undefined
    ) {}

    private get active(): boolean {
        return this._host !== undefined && this._host.enabled() && this._triggers.handlers.size > 0;
    }

    get hostsLifecycle(): boolean {
        return this.active && this._triggers.hasLifecycleHandlers;
    }

    /**
     * Refuses delivery before anything is written when handlers are hosted and the connection cannot run them:
     * the kernel must advertise occurrences and the connection must offer every delivery operation.
     * An application without handlers is never refused here; registering its triggers has its own capability check.
     * @throws {@link OccurrencesNotSupported} when hosted handlers cannot be delivered to.
     */
    async require(): Promise<void> {
        if (!this.active) return;
        if (!deliveryClientOf(this._connection) || !await this._connection.hasKernelCapability(occurrencesCapability)) throw new OccurrencesNotSupported();
    }

    /** Starts the workers of a new connection session; the previous session is finished first. */
    async start(): Promise<void> {
        const host = this._host;
        if (this._disposed || !host || !this.active) return;
        if (this.bindings(false).length === 0) return;
        this._workers ??= new OccurrenceWorkers(host.lifecycle, () => this.environment(host), this._namespace,
            () => this.bindings(false), host.activator && this.activation(host.store, host.activator));
        await this._workers.start();
    }

    /** Creates the lifecycle-only workers of one scope; the activation owns their lifetime. */
    lifecycleWorkers(scope: OccurrenceDeliveryScope, store: OccurrenceDeliveryHost['store']): OccurrenceWorkers | undefined {
        const host = this._host;
        if (!host || !this.active || !this._triggers.hasLifecycleHandlers) return undefined;
        return new OccurrenceWorkers(host.lifecycle, () => this.environment(host), scope,
            () => this.bindings(true), host.activator && this.activation(store, host.activator));
    }

    private bindings(lifecycle: boolean) {
        return [...this._triggers.handlers].filter(([trigger]) => isLifecycleTrigger(trigger) === lifecycle)
            .map(([triggerType, handler]) => ({ trigger: this._triggers.get(triggerType).Id, triggerType, handler }));
    }

    /** Stops the workers permanently, including workers that registration has not started yet. */
    dispose(): void {
        this._disposed = true;
        this._workers?.dispose();
    }

    // Resolved for every session: a reconnect replaces the channel, and the old client sends over a closed transport.
    private environment(host: OccurrenceDeliveryHost): OccurrenceDeliveryEnvironment | undefined {
        const client = deliveryClientOf(this._connection);
        if (!client) return undefined;
        return {
            eventStore: this._eventStore,
            client,
            supported: () => this._connection.hasKernelCapability(occurrencesCapability),
            lifecycle: host.lifecycle,
            clock: { now: () => performance.now() },
            logger: host.logger
        };
    }

    private activation(store: OccurrenceDeliveryHost['store'], activator: ClientArtifactsActivator): OccurrenceActivation {
        return {
            activator,
            contextFor: occurrence => ({
                kind: ArtifactKind.OccurrenceHandler,
                artifactId: occurrence.trigger,
                ...store(),
                eventSequenceId: '',
                partition: '',
                signal: occurrence.signal,
                delivery: ArtifactDelivery.Occurrence,
                occurrence
            })
        };
    }
}
