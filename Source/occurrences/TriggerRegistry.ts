// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { OccurrencesClient, TriggerRegistration } from '@cratis/chronicle.contracts';
import type { Constructor } from '@cratis/fundamentals';
import type { IClientArtifactsProvider } from '../artifacts/IClientArtifactsProvider.js';
import { ensureCommandResponse } from '../connection/callResults.js';
import { getOccurrenceHandlerTrigger } from './occurrenceHandler.js';
import { getTriggerMetadata } from './trigger.js';
import { prepareTriggerRegistration } from './TriggerRegistration.js';
import { TriggerNotValid } from './TriggerNotValid.js';
import { Startup } from './Startup.js';
import { Shutdown } from './Shutdown.js';

/** @internal Whether this is a kernel-recorded lifecycle trigger rather than a namespace trigger. */
export const isLifecycleTrigger = (type: Function | undefined): boolean => type === Startup || type === Shutdown;

function lifecycleRegistration(type: Constructor): TriggerRegistration {
    // Only SDK-owned lifecycle types may use the reserved trigger identities.
    const metadata = getTriggerMetadata(type)!;
    return { Id: metadata.id, Name: type.name, Schema: JSON.stringify(metadata.schema) };
}

/** @internal Discovers trigger contracts and handlers and registers the contracts for a store. */
export class TriggerRegistry {
    private _registrations = new Map<Function, TriggerRegistration>();
    private _handlers = new Map<Constructor, Constructor>();

    constructor(private readonly _eventStore: string, private readonly _artifacts: IClientArtifactsProvider) {}

    get handlers(): ReadonlyMap<Constructor, Constructor> {
        return this._handlers;
    }

    get hasLifecycleHandlers(): boolean {
        return [...this._handlers.keys()].some(isLifecycleTrigger);
    }

    discover(): void {
        const registrations = this.discoverTriggers();
        const handlers = this.discoverHandlers(registrations);
        this._registrations = registrations;
        this._handlers = handlers;
    }

    private discoverTriggers(): Map<Function, TriggerRegistration> {
        const registrations = new Map<Function, TriggerRegistration>();
        const identities = new Set<string>();
        const types = (this._artifacts.triggers ?? []).filter(type => !isLifecycleTrigger(type));
        if (this._artifacts.occurrenceHandlers?.some(handler => isLifecycleTrigger(getOccurrenceHandlerTrigger(handler)))) {
            types.push(Startup, Shutdown);
        }
        for (const type of new Set(types)) {
            const registration = isLifecycleTrigger(type) ? lifecycleRegistration(type) : prepareTriggerRegistration(type);
            if (identities.has(registration.Id)) throw new TriggerNotValid(`Multiple trigger types declare '${registration.Id}'.`);
            identities.add(registration.Id);
            registrations.set(type, registration);
        }
        return registrations;
    }

    private discoverHandlers(registrations: ReadonlyMap<Function, TriggerRegistration>): Map<Constructor, Constructor> {
        const handlers = new Map<Constructor, Constructor>();
        const unhandled = new Set<Function>(registrations.keys());
        for (const handler of new Set(this._artifacts.occurrenceHandlers)) {
            const trigger = getOccurrenceHandlerTrigger(handler);
            if (!trigger || !unhandled.delete(trigger)) {
                throw new TriggerNotValid(`Handler '${handler.name}' must target a discovered trigger without another handler.`);
            }
            handlers.set(trigger, handler);
        }
        return handlers;
    }

    get(type: Function | undefined): TriggerRegistration {
        const registration = type && this._registrations.get(type);
        if (!registration) throw new TriggerNotValid(`Trigger '${type?.name ?? ''}' has not been discovered in this event store.`);
        return registration;
    }

    async register(send: OccurrencesClient['registerTriggers']): Promise<void> {
        if (this._registrations.size === 0) return;
        const result = ensureCommandResponse('Occurrences.RegisterTriggers', await send({
            EventStore: this._eventStore,
            Triggers: [...this._registrations.values()]
        }));
        if (!result) throw new TriggerNotValid('The kernel did not return the trigger registration outcome.');
        if (!result.Registered) throw new TriggerNotValid(result.Errors.join('\n'));
    }
}
