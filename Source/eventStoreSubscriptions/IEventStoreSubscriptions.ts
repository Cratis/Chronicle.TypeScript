// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { NamedTag } from '../events/NamedTag.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventStoreSubscriptionDefinition } from './EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from './EventStoreSubscriptionId.js';
import { IEventStoreSubscriptionBuilder } from './IEventStoreSubscriptionBuilder.js';

/** Internal hook that verifies filter support before returning a writer for an implicit send. */
export const prepareFilteredSubscription = Symbol('prepareFilteredSubscription');

/**
 * Defines the API for managing event store subscriptions.
 */
export interface IEventStoreSubscriptions {
    /**
     * Subscribe to events from a source event store.
     * @param subscriptionId - The unique identifier for the subscription.
     * @param sourceEventStore - The source event store to subscribe to.
     * @param configure - Optional callback to configure the subscription.
     * @param namedTags - Optional named-tag filters. Values under the same name are alternatives.
     */
    subscribe(
        subscriptionId: EventStoreSubscriptionId | string,
        sourceEventStore: EventStoreName | string,
        configure?: (builder: IEventStoreSubscriptionBuilder) => void,
        namedTags?: readonly NamedTag[]
    ): Promise<void>;

    /**
     * Removes a subscription by its identifier.
     * @param subscriptionId - The subscription identifier to remove.
     */
    unsubscribe(subscriptionId: EventStoreSubscriptionId | string): Promise<void>;

    /**
     * Gets all subscriptions registered for this event store.
     * @returns A collection of {@link EventStoreSubscriptionDefinition}.
     */
    getAll(): Promise<EventStoreSubscriptionDefinition[]>;

    [prepareFilteredSubscription]?(): Promise<IEventStoreSubscriptions['subscribe']>;
}
