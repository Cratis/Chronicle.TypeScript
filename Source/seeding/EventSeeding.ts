// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createLogger } from '../logging/createLogger.js';
import { IClientArtifactsProvider } from '../artifacts/index.js';
import { ChronicleConnection } from '../connection/index.js';
import { ClientError, Status } from 'nice-grpc-common';
import { ensureCommandSuccess, ensureQuerySuccess } from '../connection/callResults.js';
import type { EventForEventSourceId } from '../eventSequences/EventForEventSourceId.js';
import { ResolvedEventRouting } from '../eventSources/ResolvedEventRouting.js';
import type { IEventSources } from '../eventSources/IEventSources.js';
import { EventStoreNamespaceName } from '../EventStoreNamespaceName.js';
import { getEventTypeFor } from '../events/eventTypeDecorator.js';
import { getTagsFor } from '../events/tagDecorator.js';
import { ICanSeedEvents } from './ICanSeedEvents.js';
import { IEventSeeding } from './IEventSeeding.js';
import { IEventSeedingBuilder } from './IEventSeedingBuilder.js';
import { IEventSeedingScopeBuilder } from './IEventSeedingScopeBuilder.js';
import { EventSeedingFieldNotSupported } from './EventSeedingFieldNotSupported.js';
import type { EventSeedingRouting } from './EventSeedingRouting.js';
import { EventSeedingRoutingNotSupported } from './EventSeedingRoutingNotSupported.js';

const defaultEventSourceType = 'Default';
const allEventStreamType = 'All';
const defaultEventStreamId = 'Default';

/** Fields of an event for an event source identifier that seed data cannot carry. */
const unsupportedFields = ['occurred', 'subject', 'namedTags', 'correlationId', 'causedBy', 'generation', 'sourceSequenceNumber'] as const;

interface SeedingEntry {
    readonly eventSourceId: string;
    readonly eventTypeId: string;
    readonly content: string;
    readonly tags: string[];
    readonly isGlobal: boolean;
    readonly targetNamespace: string;
    readonly eventSourceType?: string;
    readonly eventStreamType?: string;
    readonly eventStreamId?: string;
}

const isRouted = (value: string | undefined, unrouted: string) => value !== undefined && value !== '' && value !== unrouted;

const requiresRouting = (entry: SeedingEntry) =>
    isRouted(entry.eventSourceType, defaultEventSourceType) ||
    isRouted(entry.eventStreamType, allEventStreamType) ||
    isRouted(entry.eventStreamId, defaultEventStreamId);

const routedEvents = (eventSourceId: string, events: Iterable<object>, routing: EventSeedingRouting): EventForEventSourceId[] =>
    Array.from(events, event => ({
        eventSourceId,
        event,
        eventSourceType: routing.eventSourceType ?? defaultEventSourceType,
        eventStreamType: routing.eventStreamType,
        eventStreamId: routing.eventStreamId
    }));

/**
 * Implements {@link IEventSeeding}, managing discovery and registration of event seeders
 * with the Chronicle Kernel.
 */
export class EventSeeding implements IEventSeeding {
    private readonly _logger: ReturnType<typeof createLogger>;
    private readonly _entries: SeedingEntry[] = [];

    /**
     * Creates a new {@link EventSeeding} instance.
     * @param _eventStoreName - The name of the event store.
     * @param _connection - The Chronicle gRPC connection.
     * @param _clientArtifacts - Provider for discovered client artifact types.
     * @param _eventSources - Optional event sources, used to resolve events that name an event source definition.
     */
    constructor(
        private readonly _eventStoreName: string,
        private readonly _connection: ChronicleConnection,
        private readonly _clientArtifacts: IClientArtifactsProvider,
        private readonly _eventSources?: IEventSources
    ) {
        this._logger = createLogger('@cratis/chronicle/EventSeeding', _connection.logger);
    }

    /** @inheritdoc */
    for<TEvent extends object>(eventSourceId: string, events: Iterable<TEvent>, routing?: EventSeedingRouting): IEventSeedingBuilder {
        this.addFor(eventSourceId, events, routing, true, '');
        return this;
    }

    /** @inheritdoc */
    forEventSource(eventSourceId: string, events: Iterable<object>, routing?: EventSeedingRouting): IEventSeedingBuilder {
        this.addFor(eventSourceId, events, routing, true, '');
        return this;
    }

    /** @inheritdoc */
    forEvents(events: Iterable<EventForEventSourceId>): IEventSeedingBuilder {
        this.addRoutedEntries(events, true, '');
        return this;
    }

    /** @inheritdoc */
    forNamespace(namespace: string | EventStoreNamespaceName): IEventSeedingScopeBuilder {
        const targetNamespace = typeof namespace === 'string' ? new EventStoreNamespaceName(namespace).value : namespace.value;
        return new EventSeedingScopeBuilder(this, targetNamespace);
    }

    /** @inheritdoc */
    async discover(): Promise<void> {
        for (const seederType of this._clientArtifacts.seeders) {
            try {
                const seeder = new (seederType as new () => ICanSeedEvents)();
                await seeder.seed(this);
            } catch (error) {
                this._logger.warn('Failed to activate or execute event seeder - skipping seeder', {
                    seederType: seederType.name,
                    error
                });
            }
        }
    }

    /** @inheritdoc */
    async register(): Promise<void> {
        if (this._entries.length === 0) {
            return;
        }

        await this.confirmRoutingSupport();

        const globalEntries = this._entries.filter(entry => entry.isGlobal);
        const namespacedEntriesByNamespace = this.groupBy(this._entries.filter(entry => !entry.isGlobal), entry => entry.targetNamespace);

        const request = {
            EventStore: this._eventStoreName,
            GlobalByEventType: this.toEventTypeSeedEntries(globalEntries),
            GlobalByEventSource: this.toEventSourceSeedEntries(globalEntries),
            NamespacedEntries: Array.from(namespacedEntriesByNamespace.entries()).map(([namespaceName, entries]) => ({
                Namespace: namespaceName,
                ByEventType: this.toEventTypeSeedEntries(entries),
                ByEventSource: this.toEventSourceSeedEntries(entries)
            }))
        };

        ensureCommandSuccess('seed events', await this._connection.eventSeeding.seedEvents(request));
        this._entries.length = 0;
    }

    /** @deprecated Use `forNamespace(targetNamespace).forEventSource(eventSourceId, events)` instead. */
    addScoped(eventSourceId: string, events: Iterable<object>, targetNamespace: string): void {
        this.addFor(eventSourceId, events, undefined, false, targetNamespace);
    }

    addFor(eventSourceId: string, events: Iterable<object>, routing: EventSeedingRouting | undefined, isGlobal: boolean, targetNamespace: string): void {
        if (routing) {
            this.addRoutedEntries(routedEvents(eventSourceId, events, routing), isGlobal, targetNamespace);
        } else {
            this.addEntries(eventSourceId, events, isGlobal, targetNamespace);
        }
    }

    addRoutedEntries(events: Iterable<EventForEventSourceId>, isGlobal: boolean, targetNamespace: string): void {
        const prepared: SeedingEntry[] = [];
        for (const entry of events) {
            const unsupported = unsupportedFields.find(field => entry[field] !== undefined);
            if (unsupported) throw new EventSeedingFieldNotSupported(unsupported);
            const routing = ResolvedEventRouting.resolve(this._eventSources, entry.eventSource, entry.eventStream, {
                sourceType: entry.eventSourceType,
                streamType: entry.eventStreamType
            });
            const eventType = getEventTypeFor(entry.event.constructor as Function);
            const tags = [...getTagsFor(entry.event.constructor as Function).map(t => t.value), ...(entry.tags ?? []).map(t => typeof t === 'string' ? t : t.value)];
            prepared.push({
                eventSourceId: entry.eventSourceId,
                eventTypeId: eventType.id.value,
                content: JSON.stringify(entry.event),
                tags: [...new Set(tags)],
                isGlobal,
                targetNamespace,
                eventSourceType: routing?.sourceType ?? entry.eventSourceType,
                eventStreamType: routing?.streamType ?? entry.eventStreamType,
                eventStreamId: entry.eventStreamId
            });
        }
        this._entries.push(...prepared);
    }

    private async confirmRoutingSupport(): Promise<void> {
        if (!this._entries.some(requiresRouting)) return;
        try {
            const support = ensureQuerySuccess('get seeding support', await this._connection.eventSeeding.getSeedingSupport({}));
            if (!support?.RoutingSupported) throw new EventSeedingRoutingNotSupported();
        } catch (error) {
            if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new EventSeedingRoutingNotSupported();
            throw error;
        }
    }

    private addEntries<TEvent extends object>(eventSourceId: string, events: Iterable<TEvent>, isGlobal: boolean, targetNamespace: string): void {
        for (const event of events) {
            const eventType = getEventTypeFor(event.constructor as Function);
            const tags = getTagsFor(event.constructor as Function).map(t => t.value);
            this._entries.push({
                eventSourceId,
                eventTypeId: eventType.id.value,
                content: JSON.stringify(event),
                tags,
                isGlobal,
                targetNamespace
            });
        }
    }

    private groupBy<TKey extends string, TValue>(
        values: TValue[],
        keySelector: (value: TValue) => TKey
    ): Map<TKey, TValue[]> {
        const grouped = new Map<TKey, TValue[]>();
        for (const value of values) {
            const key = keySelector(value);
            const existing = grouped.get(key);
            if (existing) {
                existing.push(value);
            } else {
                grouped.set(key, [value]);
            }
        }
        return grouped;
    }

    private toEventTypeSeedEntries(entries: SeedingEntry[]): { EventTypeId: string; Entries: object[] }[] {
        const byEventType = this.groupBy(entries, entry => entry.eventTypeId);
        return Array.from(byEventType.entries()).map(([eventTypeId, groupedEntries]) => ({
            EventTypeId: eventTypeId,
            Entries: groupedEntries.map(toContractEntry)
        }));
    }

    private toEventSourceSeedEntries(entries: SeedingEntry[]): { EventSourceId: string; Entries: object[] }[] {
        const byEventSource = this.groupBy(entries, entry => entry.eventSourceId);
        return Array.from(byEventSource.entries()).map(([eventSourceId, groupedEntries]) => ({
            EventSourceId: eventSourceId,
            Entries: groupedEntries.map(toContractEntry)
        }));
    }
}

function toContractEntry(entry: SeedingEntry) {
    return {
        EventSourceId: entry.eventSourceId,
        EventTypeId: entry.eventTypeId,
        Content: entry.content,
        Tags: entry.tags,
        EventSourceType: entry.eventSourceType || defaultEventSourceType,
        EventStreamType: entry.eventStreamType || allEventStreamType,
        EventStreamId: entry.eventStreamId || defaultEventStreamId
    };
}

class EventSeedingScopeBuilder implements IEventSeedingScopeBuilder {
    constructor(private readonly _parent: EventSeeding, private readonly _targetNamespace: string) {}

    /** @inheritdoc */
    for<TEvent extends object>(eventSourceId: string, events: Iterable<TEvent>, routing?: EventSeedingRouting): IEventSeedingScopeBuilder {
        this._parent.addFor(eventSourceId, events, routing, false, this._targetNamespace);
        return this;
    }

    /** @inheritdoc */
    forEventSource(eventSourceId: string, events: Iterable<object>, routing?: EventSeedingRouting): IEventSeedingScopeBuilder {
        this._parent.addFor(eventSourceId, events, routing, false, this._targetNamespace);
        return this;
    }

    /** @inheritdoc */
    forEvents(events: Iterable<EventForEventSourceId>): IEventSeedingScopeBuilder {
        this._parent.addRoutedEntries(events, false, this._targetNamespace);
        return this;
    }
}
