// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventTypeVisibility } from '@cratis/chronicle.contracts';
import { Constructor } from '@cratis/fundamentals';
import { IClientArtifactsProvider } from '../artifacts/index.js';
import { ChronicleConnection } from '../connection/index.js';
import { ensureCommandSuccess } from '../connection/callResults.js';
import { getPublishingSequenceFor } from '../sinks/publishToDecorator.js';
import { EventTypeId } from './EventTypeId.js';
import { IEventTypes } from './IEventTypes.js';
import { getEventStoreFor } from './eventStoreDecorator.js';
import { getEventTypeMetadata, getEventTypeSchemaRegistration } from './eventTypeDecorator.js';
import { isPublicEventType } from './publicEventDecorator.js';
import { EventMigrationBuilder } from './migrations/EventMigrationBuilder.js';
import { EventTypeMigrators } from './migrations/EventTypeMigrators.js';
import { getEventTypeMigrationMetadata } from './migrations/eventTypeMigration.js';
import { IEventTypeMigration } from './migrations/IEventTypeMigration.js';

// Mirrors .NET client behavior for migration-only generations that do not have a local CLR/TS type.
const UNKNOWN_GENERATION_SCHEMA = '{}';

/**
 * Implements {@link IEventTypes}, managing discovery and registration of event types
 * with the Chronicle Kernel.
 */
export class EventTypes implements IEventTypes {
    private readonly _typesByGeneration = new Map<string, Constructor>();
    private readonly _latestTypes = new Map<string, Constructor>();
    private readonly _eventTypeMigrators: EventTypeMigrators;

    /**
     * Creates a new {@link EventTypes} instance.
     * @param _eventStore - The name of the event store these types belong to.
     * @param _connection - The connection used to communicate with the Kernel.
     * @param _clientArtifacts - Provider for discovered client artifact types.
     */
    constructor(
        private readonly _eventStore: string,
        private readonly _connection: ChronicleConnection,
        private readonly _clientArtifacts: IClientArtifactsProvider
    ) {
        this._eventTypeMigrators = new EventTypeMigrators(_clientArtifacts);
    }

    /** @inheritdoc */
    get all(): Constructor[] {
        return [...this._latestTypes.values()];
    }

    /** @inheritdoc */
    async discover(): Promise<void> {
        this._typesByGeneration.clear();
        this._latestTypes.clear();
        for (const type of this._clientArtifacts.eventTypes) {
            const metadata = getEventTypeMetadata(type);
            if (metadata) {
                const key = metadata.eventType.toString();
                this._typesByGeneration.set(key, type);
                const existing = this._latestTypes.get(metadata.eventType.id.value);
                if (!existing) {
                    this._latestTypes.set(metadata.eventType.id.value, type);
                    continue;
                }

                const existingMetadata = getEventTypeMetadata(existing);
                if (!existingMetadata || existingMetadata.eventType.generation.value < metadata.eventType.generation.value) {
                    this._latestTypes.set(metadata.eventType.id.value, type);
                }
            }
        }
    }

    /** @inheritdoc */
    async register(): Promise<void> {
        if (this._typesByGeneration.size === 0) {
            await this.discover();
        }

        const groupedById = new Map<string, Constructor[]>();
        for (const type of this._typesByGeneration.values()) {
            const metadata = getEventTypeMetadata(type);
            if (!metadata) {
                continue;
            }

            const existing = groupedById.get(metadata.eventType.id.value) ?? [];
            existing.push(type);
            groupedById.set(metadata.eventType.id.value, existing);
        }

        const registrations = Array.from(groupedById.values()).map(group => {
            const sorted = group
                .map(type => ({ type, metadata: getEventTypeMetadata(type)! }))
                .sort((a, b) => {
                    const left = a.metadata.eventType.generation.value;
                    const right = b.metadata.eventType.generation.value;
                    if (left < right) {
                        return -1;
                    }
                    if (left > right) {
                        return 1;
                    }
                    return 0;
                });
            const latest = sorted[sorted.length - 1];
            const generations = sorted.map(({ type, metadata }) => {
                const { schema, propertyDefaults } = getEventTypeSchemaRegistration(type);
                return {
                    Generation: metadata.eventType.generation.value,
                    Schema: schema,
                    ...(Object.keys(propertyDefaults).length ? { PropertyDefaults: propertyDefaults } : {})
                };
            });
            const registration = {
                Type: {
                    Id: latest.metadata.eventType.id.value,
                    Generation: latest.metadata.eventType.generation.value,
                    Tombstone: latest.metadata.eventType.tombstone
                },
                Schema: generations[generations.length - 1].Schema,
                Generations: generations,
                Migrations: [] as {
                    FromGeneration: number;
                    ToGeneration: number;
                    UpcastJmesPath: string;
                    DowncastJmesPath: string;
                }[],
                EventStore: this._eventStore,
                Visibility: registrationVisibility(latest.type, this._eventStore)
            };

            for (const { type } of sorted) {
                const migratorTypes = this._eventTypeMigrators.getMigratorsFor(type);
                for (const migratorType of migratorTypes) {
                    const metadata = getEventTypeMigrationMetadata(migratorType);
                    if (!metadata) {
                        continue;
                    }

                    const migrator = new (migratorType as Constructor<IEventTypeMigration>)();
                    const upcastBuilder = new EventMigrationBuilder<unknown, unknown>();
                    migrator.upcast(upcastBuilder);

                    const downcastBuilder = new EventMigrationBuilder<unknown, unknown>();
                    migrator.downcast(downcastBuilder);

                    registration.Migrations.push({
                        FromGeneration: metadata.previousEventType.generation.value,
                        ToGeneration: metadata.eventType.generation.value,
                        UpcastJmesPath: JSON.stringify(upcastBuilder.toObject()),
                        DowncastJmesPath: JSON.stringify(downcastBuilder.toObject())
                    });

                    if (!registration.Generations.some(_ => _.Generation === metadata.previousEventType.generation.value)) {
                        registration.Generations.push({
                            Generation: metadata.previousEventType.generation.value,
                            Schema: UNKNOWN_GENERATION_SCHEMA
                        });
                    }
                    if (!registration.Generations.some(_ => _.Generation === metadata.eventType.generation.value)) {
                        registration.Generations.push({
                            Generation: metadata.eventType.generation.value,
                            Schema: UNKNOWN_GENERATION_SCHEMA
                        });
                    }
                }
            }

            return registration;
        });

        if (registrations.length === 0) {
            return;
        }

        ensureCommandSuccess('register event types', await this._connection.eventTypes.registerEventTypes({
            EventStore: this._eventStore,
            Types: registrations,
            DisableValidation: false
        }));
    }

    /** @inheritdoc */
    hasFor(id: EventTypeId): boolean {
        return this._latestTypes.has(id.value);
    }

    /** @inheritdoc */
    getTypeFor(id: EventTypeId): Constructor {
        const type = this._latestTypes.get(id.value);
        if (!type) {
            throw new Error(`No event type registered for id '${id.value}'.`);
        }
        return type;
    }
}

function registrationVisibility(type: Constructor, eventStore: string): EventTypeVisibility {
    // Like .NET EventTypeDescriptor: a type declared for an event store, this one or another, is shared across stores.
    if (getEventStoreFor(type) !== undefined) return EventTypeVisibility.Public;

    const publishingStore = getPublishingSequenceFor(type) === undefined ? undefined : eventStore;
    return isPublicEventType(type, publishingStore) ? EventTypeVisibility.Public : EventTypeVisibility.Private;
}
