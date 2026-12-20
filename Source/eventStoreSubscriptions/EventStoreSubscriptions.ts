// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createLogger } from '../logging/createLogger.js';
import { ChronicleConnection } from '../connection/index.js';
import { mergeNamedTags } from '../events/mergeNamedTags.js';
import type { NamedTag } from '../events/NamedTag.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventType, EventTypeGeneration, EventTypeId, IEventTypes } from '../events/index.js';
import { EventStoreSubscriptionBuilder } from './EventStoreSubscriptionBuilder.js';
import type { EventStoreSubscriptionDefinitionContract } from './contracts.js';
import { EventStoreSubscriptionDefinition, type EventStoreSubscriptionConstraint } from './EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from './EventStoreSubscriptionId.js';
import { IEventStoreSubscriptionBuilder } from './IEventStoreSubscriptionBuilder.js';
import { prepareFilteredSubscription, type IEventStoreSubscriptions } from './IEventStoreSubscriptions.js';

/**
 * Represents an implementation of {@link IEventStoreSubscriptions}.
 */
export class EventStoreSubscriptions implements IEventStoreSubscriptions {
    private readonly _logger: ReturnType<typeof createLogger>;

    constructor(
        private readonly _eventTypes: IEventTypes,
        private readonly _targetEventStore: string,
        private readonly _connection: ChronicleConnection
    ) {
        this._logger = createLogger('@cratis/chronicle/EventStoreSubscriptions', _connection.logger);
    }

    /** @inheritdoc */
    async subscribe(
        subscriptionId: EventStoreSubscriptionId | string,
        sourceEventStore: EventStoreName | string,
        configure?: (builder: IEventStoreSubscriptionBuilder) => void,
        namedTags?: readonly NamedTag[]
    ): Promise<void> {
        return this.sendSubscription(false, subscriptionId, sourceEventStore, configure, namedTags);
    }

    async [prepareFilteredSubscription](): Promise<IEventStoreSubscriptions['subscribe']> {
        await this.verifyFilterSupport();
        return this.sendSubscription.bind(this, true);
    }

    private async sendSubscription(
        filtersVerified: boolean,
        subscriptionId: EventStoreSubscriptionId | string,
        sourceEventStore: EventStoreName | string,
        configure?: (builder: IEventStoreSubscriptionBuilder) => void,
        namedTags?: readonly NamedTag[]
    ): Promise<void> {
        const id = typeof subscriptionId === 'string' ? new EventStoreSubscriptionId(subscriptionId) : subscriptionId;
        const source = typeof sourceEventStore === 'string' ? sourceEventStore : sourceEventStore.value;
        const builder = new EventStoreSubscriptionBuilder(this._eventTypes, id, source);
        configure?.(builder);
        const definition = builder.build();
        const filters = mergeNamedTags(namedTags);
        if (filters.length > 0 && !filtersVerified) await this.verifyFilterSupport();

        this._logger.info('Registering event store subscription', {
            targetEventStore: this._targetEventStore,
            subscriptionId: id.value,
            sourceEventStore: source,
            eventTypeCount: definition.eventTypes.length
        });

        await this._connection.eventStoreSubscriptions.add({
            TargetEventStore: this._targetEventStore,
            Subscriptions: [{
                Identifier: definition.id.value,
                SourceEventStore: definition.sourceEventStore,
                EventTypes: definition.eventTypes.map(_ => ({
                    Id: _.id.value,
                    Generation: _.generation.value,
                    Tombstone: _.tombstone
                })),
                ...(filters.length > 0 ? { NamedTags: filters.map(tag => ({ Name: tag.name, Value: tag.value })) } : {})
            }]
        });
    }

    private async verifyFilterSupport(): Promise<void> {
        if (!supportsSubscriptionFilters(await this._connection.getKernelVersion())) {
            throw new Error('Named-tag subscription filters require Chronicle kernel 19.131.0 or later with compatibility checking enabled.');
        }
    }

    /** @inheritdoc */
    async unsubscribe(subscriptionId: EventStoreSubscriptionId | string): Promise<void> {
        const id = typeof subscriptionId === 'string' ? subscriptionId : subscriptionId.value;

        this._logger.info('Removing event store subscription', {
            targetEventStore: this._targetEventStore,
            subscriptionId: id
        });

        await this._connection.eventStoreSubscriptions.remove({
            TargetEventStore: this._targetEventStore,
            SubscriptionIds: [id]
        });
    }

    /** @inheritdoc */
    async getAll(): Promise<EventStoreSubscriptionDefinition[]> {
        const response = await this._connection.eventStoreSubscriptions.getSubscriptions({
            TargetEventStore: this._targetEventStore
        });

        return (response.items ?? []).map(definition => {
            const constraints = constraintsOf(definition);
            return new EventStoreSubscriptionDefinition(
                new EventStoreSubscriptionId(definition.Identifier),
                definition.SourceEventStore,
                (definition.EventTypes ?? []).map(eventType => new EventType(
                    new EventTypeId(eventType.Id),
                    new EventTypeGeneration(eventType.Generation),
                    eventType.Tombstone
                )),
                constraints.length > 0,
                constraints,
                definition.NamedTags?.map(({ Name, Value }) => ({ name: Name, value: Value }))
            );
        });
    }
}

function supportsSubscriptionFilters(kernelVersion?: string): boolean {
    const version = /^(\d+)\.(\d+)\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/.exec(kernelVersion ?? '');
    return version !== null && (Number(version[1]) > 19 || (Number(version[1]) === 19 && Number(version[2]) >= 131));
}

function constraintsOf(definition: EventStoreSubscriptionDefinitionContract): EventStoreSubscriptionConstraint[] {
    const constraints: EventStoreSubscriptionConstraint[] = [];
    if ((definition.NamedTags?.length ?? 0) > 0) constraints.push('namedTags');
    if ((definition.SourceNamespaces?.length ?? 0) > 0) constraints.push('sourceNamespaces');
    if ((definition.GenerationDelivery ?? 0) !== 0) constraints.push('pinnedGenerationDelivery');
    return constraints;
}
