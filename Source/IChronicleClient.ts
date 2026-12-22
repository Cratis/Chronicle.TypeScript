// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ChronicleOptions } from './ChronicleOptions.js';
import { EventStoreName } from './EventStoreName.js';
import { EventStoreNamespaceName } from './EventStoreNamespaceName.js';
import { IEventStore } from './IEventStore.js';
import type { EventStoreStartupStatus } from './EventStoreStartupStatus.js';
import type { RegistrationMode } from './RegistrationMode.js';
import type { IFederationEnrollments } from './federation/IFederationEnrollments.js';
import type { IFederationPolicies } from './federation/IFederationPolicies.js';

/**
 * Defines the Cratis Chronicle client API surface.
 *
 * The Chronicle client is the primary entry point for interacting with the
 * Chronicle Kernel. Use it to obtain event stores, which in turn provide access
 * to event sequences for appending and observing events.
 */
export interface IChronicleClient {
    /** The options used to configure the client. */
    readonly options: ChronicleOptions;

    /** Hosted federation enrollment operations on the connected kernel, when supported. */
    readonly federation?: IFederationEnrollments;

    /** Hosted federation policies and link status on the connected kernel, when supported. */
    readonly federationPolicies?: IFederationPolicies;

    /**
     * Gets or creates an event store by name and optional namespace.
     * If no namespace is provided, the default namespace is used.
     * @param name - The name of the event store.
     * @param namespace - Optional namespace name within the event store.
     * @param registrationMode - Optional mode for this handle, distinct from other cached modes.
     * @returns The event store.
     */
    getEventStore(name: string | EventStoreName, namespace?: string | EventStoreNamespaceName, registrationMode?: RegistrationMode): Promise<IEventStore>;

    /** Reads a cached handle's local startup status without resolving a namespace or contacting the kernel. */
    getStartupStatus?(name: string | EventStoreName, namespace: string | EventStoreNamespaceName, registrationMode?: RegistrationMode): EventStoreStartupStatus;

    /** Evicts cached handles from automatic registration without closing the shared connection. */
    evictEventStores?(): void;

    /**
     * Lists all event stores registered with the Chronicle Kernel.
     * @returns An array of event store names.
     */
    getEventStores(): Promise<EventStoreName[]>;

    /**
     * Disposes of the client and releases all underlying resources.
     */
    dispose(): void;
}
