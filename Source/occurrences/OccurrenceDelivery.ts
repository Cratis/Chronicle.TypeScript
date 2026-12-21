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
import { OccurrencesNotSupported } from './OccurrencesNotSupported.js';
import { OccurrenceWorkers } from './OccurrenceWorkers.js';
import type { OccurrencesConnection } from './Occurrences.js';
import type { TriggerRegistry } from './TriggerRegistry.js';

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

    /**
     * Refuses delivery before anything is sent when the connection cannot run it.
     * @throws {@link OccurrencesNotSupported} when a delivery operation is missing.
     */
    require(): void {
        if (this.active && !deliveryClientOf(this._connection)) throw new OccurrencesNotSupported();
    }

    /** Starts the workers of a new connection session; the previous session is finished first. */
    async start(): Promise<void> {
        const host = this._host;
        const client = this.active ? deliveryClientOf(this._connection) : undefined;
        if (!host || !client) return;
        this._workers ??= new OccurrenceWorkers({
            eventStore: this._eventStore,
            client,
            supported: () => this._connection.hasKernelCapability('occurrences'),
            lifecycle: host.lifecycle,
            clock: { now: () => Date.now() },
            logger: host.logger
        }, this._namespace, () => [...this._triggers.handlers].map(([trigger, handler]) => ({ trigger: this._triggers.get(trigger).Id, handler })),
        host.activator && this.activation(host, host.activator));
        await this._workers.start();
    }

    /** Stops the workers permanently. */
    dispose(): void {
        this._workers?.dispose();
    }

    private activation(host: OccurrenceDeliveryHost, activator: ClientArtifactsActivator): OccurrenceActivation {
        return {
            activator,
            contextFor: occurrence => ({
                kind: ArtifactKind.OccurrenceHandler,
                artifactId: occurrence.trigger,
                ...host.store(),
                eventSequenceId: '',
                partition: '',
                signal: occurrence.signal,
                delivery: ArtifactDelivery.Occurrence,
                occurrence
            })
        };
    }
}
