// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventStore } from '../../../../EventStore.js';
import { EventStoreName } from '../../../../EventStoreName.js';
import { EventStoreNamespaceName } from '../../../../EventStoreNamespaceName.js';
import { EventStoreStartupTracker } from '../../../../EventStoreStartupTracker.js';
import { RegistrationMode } from '../../../../RegistrationMode.js';
import type { IClientArtifactsProvider } from '../../../../artifacts/IClientArtifactsProvider.js';
import type { ChronicleConnection } from '../../../../connection/ChronicleConnection.js';
import { ConnectionLifecycle } from '../../../../connection/ConnectionLifecycle.js';
import { occurrenceHandler } from '../../../occurrenceHandler.js';
import { trigger } from '../../../trigger.js';
import { a_delivery_kernel } from '../../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { noArtifacts } from '../../../for_TriggerRegistry/given/an_event_store.js';

@trigger('order-placed')
export class OrderPlaced {}

export const handled: { trigger: unknown; id: string }[] = [];

@occurrenceHandler(OrderPlaced)
export class OrderPlacedHandler {
    handle(payload: unknown, context: { id: string }): void {
        handled.push({ trigger: payload, id: context.id });
    }
}

const artifacts = { ...noArtifacts, triggers: [OrderPlaced], occurrenceHandlers: [OrderPlacedHandler] } as IClientArtifactsProvider;

interface Options {
    readonly shortLived?: boolean;
    readonly skipKeepAlive?: boolean;
    readonly namespace?: string;
}

/** An event store with one discovered trigger and handler, connected to a delivering kernel. */
export function a_delivering_event_store({ shortLived = false, skipKeepAlive = false, namespace = 'tenant-a' }: Options = {}) {
    const kernel = new a_delivery_kernel();
    const connection = new Proxy(kernel.connection, {
        get: (target, property) => Reflect.has(target, property) ? Reflect.get(target, property)
            : property === 'logger' ? undefined : {}
    }) as unknown as ChronicleConnection;
    const store = new EventStore(new EventStoreName('store'), new EventStoreNamespaceName(namespace), connection,
        new ConnectionLifecycle(), 'sink', artifacts, undefined, undefined, undefined, undefined, skipKeepAlive);
    store.configureStartup(RegistrationMode.Inline, new EventStoreStartupTracker(), shortLived);
    handled.length = 0;
    return { store, kernel };
}
