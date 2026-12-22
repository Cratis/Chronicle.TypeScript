// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { NamedTag } from '../events/NamedTag.js';
import { EventStoreName } from '../EventStoreName.js';
import { EventStoreSubscriptionDefinition } from './EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from './EventStoreSubscriptionId.js';
import type { EventStoreSubscriptionReadiness } from './EventStoreSubscriptionReadiness.js';
import { IEventStoreSubscriptionBuilder } from './IEventStoreSubscriptionBuilder.js';

/** Internal hook that verifies filter support before returning a writer for an implicit send. */
export const prepareFilteredSubscription = Symbol('prepareFilteredSubscription');

/**
 * Defines the API for managing event store subscriptions.
 */
export interface IEventStoreSubscriptions {
    /**
     * Subscribe to events from a source event store.
     * Without event types from `configure`, every event type this client knows is subscribed. When it knows none, the
     * subscription receives no events, or keeps the event types it was registered with before, and a warning is logged.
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
     * Waits until a subscription listens to its event types. Subscribing does not fail when a subscription is not
     * listening yet, so call this before publishing events the subscription must receive. Optional so that existing
     * implementations keep compiling; the client's own implementation always provides it.
     * @param subscriptionId - The subscription to wait for.
     * @param timeoutMs - The longest time to wait, in milliseconds. The kernel caps it at its configured subscription
     * readiness timeout; zero answers {@link EventStoreSubscriptionReadiness.NotReady} without checking.
     * @returns The {@link EventStoreSubscriptionReadiness}; {@link EventStoreSubscriptionReadiness.Unknown} when the
     * kernel predates the check, which does not mean the subscription is ready.
     */
    waitUntilReady?(subscriptionId: EventStoreSubscriptionId | string, timeoutMs: number): Promise<EventStoreSubscriptionReadiness>;

    /**
     * Gets all subscriptions registered for this event store.
     * @returns A collection of {@link EventStoreSubscriptionDefinition}.
     */
    getAll(): Promise<EventStoreSubscriptionDefinition[]>;

    [prepareFilteredSubscription]?(): Promise<IEventStoreSubscriptions['subscribe']>;
}
