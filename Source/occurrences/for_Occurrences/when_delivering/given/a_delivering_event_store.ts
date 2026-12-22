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
import type { OccurrenceContext } from '../../../OccurrenceContext.js';
import { eventType } from '../../../../events/eventTypeDecorator.js';
import { occurrenceHandler } from '../../../occurrenceHandler.js';
import { trigger } from '../../../trigger.js';
import { a_delivery_kernel } from '../../../for_OccurrenceWorkers/given/a_delivery_kernel.js';
import { noArtifacts } from '../../../for_TriggerRegistry/given/an_event_store.js';

@eventType('order-shipped')
export class OrderShipped {}

class OrderDetails {
    placedAt = new Date(0);

    date(): string {
        return this.placedAt.toISOString();
    }
}

@trigger('order-placed')
export class OrderPlaced {
    orderId = '';
    details = new OrderDetails();

    describe(): string {
        return `${this.orderId} at ${this.details.date()}`;
    }
}

/** What the discovered handler saw, and whether it should keep running until released. */
export const handled: { description: string; id: string; context: OccurrenceContext }[] = [];
export const gate = { block: false, releases: [] as (() => void)[] };

@occurrenceHandler(OrderPlaced)
export class OrderPlacedHandler {
    handle(payload: OrderPlaced, context: OccurrenceContext): Promise<void> | void {
        handled.push({ description: payload.describe(), id: context.id, context });
        if (gate.block) return new Promise<void>(resolve => gate.releases.push(resolve));
    }
}

const withHandlers = { ...noArtifacts, eventTypes: [OrderShipped], triggers: [OrderPlaced], occurrenceHandlers: [OrderPlacedHandler] } as IClientArtifactsProvider;
const triggersOnly = { ...noArtifacts, eventTypes: [OrderShipped], triggers: [OrderPlaced], occurrenceHandlers: [] } as IClientArtifactsProvider;

interface Options {
    readonly shortLived?: boolean;
    readonly skipKeepAlive?: boolean;
    readonly namespace?: string;
    readonly handlers?: boolean;
}

/**
 * An event store with one discovered trigger and, unless disabled, its handler, connected to a delivering kernel.
 * `sent` records every call the store makes on a connection service other than occurrences.
 */
export function a_delivering_event_store({ shortLived = false, skipKeepAlive = false, namespace = 'tenant-a', handlers = true }: Options = {}) {
    const kernel = new a_delivery_kernel();
    const sent: string[] = [];
    const service = (name: string) => new Proxy({}, {
        get: (_, method) => () => {
            sent.push(`${name}.${String(method)}`);
            return Promise.resolve({ IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], ExceptionStackTrace: '', AuthorizationFailureReason: '', CorrelationId: undefined });
        }
    });
    const connection = new Proxy(kernel.connection, {
        get: (target, property) => Reflect.has(target, property) ? Reflect.get(target, property)
            : property === 'logger' ? undefined : service(String(property))
    }) as unknown as ChronicleConnection;
    const lifecycle = new ConnectionLifecycle();
    const store = new EventStore(new EventStoreName('store'), new EventStoreNamespaceName(namespace), connection,
        lifecycle, 'sink', handlers ? withHandlers : triggersOnly, undefined, undefined, undefined, undefined, skipKeepAlive);
    store.configureStartup(RegistrationMode.Inline, new EventStoreStartupTracker(), shortLived);
    handled.length = 0;
    gate.block = false;
    gate.releases.length = 0;
    return { store, kernel, lifecycle, sent };
}
