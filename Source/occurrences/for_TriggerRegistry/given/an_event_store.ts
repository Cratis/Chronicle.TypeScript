// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventStore } from '../../../EventStore.js';
import { EventStoreName } from '../../../EventStoreName.js';
import { EventStoreNamespaceName } from '../../../EventStoreNamespaceName.js';
import { EventStoreStartupTracker } from '../../../EventStoreStartupTracker.js';
import { RegistrationMode } from '../../../RegistrationMode.js';
import type { IClientArtifactsProvider } from '../../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../../connection/ChronicleConnection.js';
import { ConnectionLifecycle } from '../../../connection/ConnectionLifecycle.js';
import { a_kernel_occurrences_service } from '../../for_Occurrences/given/a_kernel_occurrences_service.js';

export function an_event_store(artifacts?: IClientArtifactsProvider, kernel = new a_kernel_occurrences_service()) {
    const connection = new Proxy(kernel.connection, {
        get: (target, property) => Reflect.has(target, property) ? Reflect.get(target, property)
            : property === 'logger' ? undefined : {}
    }) as unknown as ChronicleConnection;
    const store = new EventStore(new EventStoreName('store'), new EventStoreNamespaceName('tenant-a'), connection,
        new ConnectionLifecycle(), 'sink', artifacts);
    const startup = new EventStoreStartupTracker();
    store.configureStartup(RegistrationMode.Inline, startup, true);
    return { store, kernel, startup };
}

export const noArtifacts: IClientArtifactsProvider = {
    eventTypes: [], readModels: [], reactors: [], reducers: [], seeders: [], constraints: [], projections: [],
    webhooks: [], eventTypeMigrations: [], globalForHandlers: []
};
