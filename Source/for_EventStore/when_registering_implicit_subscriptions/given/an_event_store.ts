// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { vi, type Mock } from 'vitest';
import { EventStore } from '../../../EventStore.js';
import { EventStoreName } from '../../../EventStoreName.js';
import { EventStoreNamespaceName } from '../../../EventStoreNamespaceName.js';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import { ConnectionLifecycle } from '../../../connection/ConnectionLifecycle.js';
import { eventStore, eventType, handles } from '../../../events/index.js';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import { reactor } from '../../../reactors/reactor.js';

@eventType('external-event')
@eventStore('other')
class ExternalEvent {}

@eventType('second-event')
@eventStore('second')
class SecondEvent {}

@reactor('external-reactor')
class ExternalReactor {
    @handles(ExternalEvent)
    onExternal() {}
}

@reactor('ambiguous-reactor')
class AmbiguousReactor extends ExternalReactor {
    @handles(SecondEvent)
    onSecond() {}
}

export const subscription = {
    TargetEventStore: 'store',
    Subscriptions: [{ Identifier: 'other', SourceEventStore: 'other', EventTypes: [
        { Id: 'external-event', Generation: 1, Tombstone: false }
    ] }]
};

/** A real event store and the relevant kernel calls captured during registration. */
interface RegistrationContext {
    readonly store: EventStore;
    readonly add: Mock;
    readonly remove: Mock;
    /** The subscriptions the kernel lists, which add and remove change as they are acknowledged. */
    readonly subscriptions: Map<string, unknown>;
    readonly registerEventTypes: Mock;
    readonly observe: Mock;
    readonly registerProjection: Mock;
    readonly getObserverInformation: Mock;
}

/** Creates an event store with in-memory kernel acknowledgments. */
export function an_event_store(reactorType = ExternalReactor, overrides: Partial<IClientArtifactsProvider> = {}): RegistrationContext {
    const observe = vi.fn((_requests: unknown, options: { signal: AbortSignal }) => (async function* () {
        if (!options.signal.aborted) {
            await new Promise<void>(resolve => options.signal.addEventListener('abort', () => resolve(), { once: true }));
        }
    })());
    const subscriptions = new Map<string, unknown>();
    const add = vi.fn(async (request: { Subscriptions: { Identifier: string }[] }) => {
        for (const definition of request.Subscriptions) subscriptions.set(definition.Identifier, definition);
        return {};
    });
    const remove = vi.fn(async (request: { SubscriptionIds: string[] }) => {
        for (const id of request.SubscriptionIds) subscriptions.delete(id);
        return {};
    });
    const getSubscriptions = vi.fn(async () => ({ items: [...subscriptions.values()] }));
    const registerEventTypes = vi.fn().mockResolvedValue({});
    const registerProjection = vi.fn().mockResolvedValue({});
    const getObserverInformation = vi.fn().mockResolvedValue({});
    const register = vi.fn().mockResolvedValue({});
    const connection = new Proxy({}, {
        get: (_target, service) => {
            if (service === 'logger') return undefined;
            if (service === 'eventStoreSubscriptions') return { add, remove, getSubscriptions };
            if (service === 'eventTypes') return { registerEventTypes };
            if (service === 'projections') return { register: registerProjection };
            if (service === 'observers') return { getObserverInformation };
            if (service === 'reactors') return { observe };
            return new Proxy({}, { get: () => register });
        }
    }) as ChronicleConnection;
    const store = new EventStore(new EventStoreName('store'), EventStoreNamespaceName.default, connection, new ConnectionLifecycle(), 'sink', {
        eventTypes: [ExternalEvent, SecondEvent], reactors: [reactorType], reducers: [], readModels: [], projections: [],
        seeders: [], constraints: [], webhooks: [], eventTypeMigrations: [], globalForHandlers: [], ...overrides
    });
    return { store, add, remove, subscriptions, registerEventTypes, observe, registerProjection, getObserverInformation };
}

export { AmbiguousReactor, ExternalEvent, SecondEvent };
