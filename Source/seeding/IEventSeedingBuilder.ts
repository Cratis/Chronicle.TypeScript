// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventForEventSourceId } from '../eventSequences/EventForEventSourceId.js';
import type { EventSeedingRouting } from './EventSeedingRouting.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import { IEventSeedingScopeBuilder } from './IEventSeedingScopeBuilder.js';

/**
 * Defines a builder for seeding events in the event store.
 */
export interface IEventSeedingBuilder {
    /**
     * Seeds events for a specific event source id.
     * By default, seed data applies to all namespaces globally.
     * @param eventSourceId - The event source id to seed for.
     * @param events - The events to seed.
     * @param routing - Optional event stream and event source type to write the events to.
     * @returns The builder for chaining.
     */
    for<TEvent extends object>(eventSourceId: string, events: Iterable<TEvent>, routing?: EventSeedingRouting): IEventSeedingBuilder;

    /**
     * Seeds events of multiple types for a specific event source id.
     * By default, seed data applies to all namespaces globally.
     * @param eventSourceId - The event source id to seed for.
     * @param events - The events to seed.
     * @param routing - Optional event stream and event source type to write the events to.
     * @returns The builder for chaining.
     */
    forEventSource(eventSourceId: string, events: Iterable<object>, routing?: EventSeedingRouting): IEventSeedingBuilder;

    /**
     * Seeds events that each carry their own event source identifier and, optionally, routing: an event source
     * definition with a declared stream, or an explicit event source type, event stream type and event stream identifier.
     * Optional for custom implementations.
     * Fields seed data cannot carry (occurrence time, subject, named tags, correlation, causation, generation and
     * source sequence number) are refused with {@link EventSeedingFieldNotSupported}.
     * @param events - The events to seed.
     * @returns The builder for chaining.
     */
    forEvents?(events: Iterable<EventForEventSourceId>): IEventSeedingBuilder;

    /**
     * Configures seed data to be specific to a namespace.
     * @param namespace - The namespace to seed for.
     * @returns A scoped builder for namespace-specific seed data.
     */
    forNamespace(namespace: string | EventStoreNamespaceName): IEventSeedingScopeBuilder;
}
