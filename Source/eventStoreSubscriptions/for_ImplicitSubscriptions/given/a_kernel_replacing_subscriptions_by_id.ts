// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventType, EventTypeGeneration, EventTypeId } from '../../../events/index.js';
import { EventStoreSubscriptionDefinition } from '../../EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from '../../EventStoreSubscriptionId.js';
import type { IEventStoreSubscriptionBuilder } from '../../IEventStoreSubscriptionBuilder.js';
import type { IEventStoreSubscriptions } from '../../IEventStoreSubscriptions.js';

/** The subscriptions of one target store as the kernel keeps them: a registration replaces the one with its identifier. */
export class a_kernel_replacing_subscriptions_by_id {
    readonly definitions = new Map<string, EventStoreSubscriptionDefinition>();

    /** Gets the subscriptions of the target store, as seen by one client. */
    readonly subscriptions: IEventStoreSubscriptions = {
        subscribe: async (subscriptionId, sourceEventStore, configure) => {
            const id = typeof subscriptionId === 'string' ? subscriptionId : subscriptionId.value;
            const source = typeof sourceEventStore === 'string' ? sourceEventStore : sourceEventStore.value;
            const types: EventType[] = [];
            const builder = {
                withEventType: (type: EventTypeId) => {
                    types.push(new EventType(type, EventTypeGeneration.first, false));
                    return builder;
                }
            } as unknown as IEventStoreSubscriptionBuilder;
            configure?.(builder);
            this.definitions.set(id, new EventStoreSubscriptionDefinition(new EventStoreSubscriptionId(id), source, types));
        },
        unsubscribe: async subscriptionId => {
            this.definitions.delete(typeof subscriptionId === 'string' ? subscriptionId : subscriptionId.value);
        },
        getAll: async () => [...this.definitions.values()]
    };

    /**
     * Gets the event types a subscription forwards.
     * @param id - The subscription identifier.
     * @returns The event type identifiers, sorted.
     */
    eventTypesOf(id: string): string[] {
        return (this.definitions.get(id)?.eventTypes ?? []).map(type => type.id.value).sort();
    }
}
