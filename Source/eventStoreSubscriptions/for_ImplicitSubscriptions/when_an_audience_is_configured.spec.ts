// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { EventType, EventTypeGeneration, EventTypeId, type IEventTypes } from '../../events/index.js';
import { AddEventStoreSubscriptionsMessage, type AddEventStoreSubscriptions } from '../contracts.js';
import { EventStoreSubscriptionDefinition } from '../EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from '../EventStoreSubscriptionId.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';
import { ImplicitSubscriptionIsConstrained } from '../ImplicitSubscriptionIsConstrained.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

describe('when an implicit subscription has configured audiences', () => {
    it('sends the normalized alternatives as named-tag filters for the configured source only', async () => {
        const add = vi.fn((request: AddEventStoreSubscriptions) => {
            const bytes = AddEventStoreSubscriptionsMessage.encode(request).finish();
            return Promise.resolve(AddEventStoreSubscriptionsMessage.decode(bytes).Subscriptions[0]);
        });
        const connection = { getKernelVersion: async () => '19.258.0', eventStoreSubscriptions: { add, getSubscriptions: async () => ({ items: [] }) } } as unknown as ChronicleConnection;
        const subscriptions = new EventStoreSubscriptions({ hasFor: () => false } as unknown as IEventTypes, 'target', connection);
        const implicit = new ImplicitSubscriptions(subscriptions, { first: [' one ', '', 'two', 'one'] });
        await implicit.replace('observers', ['first', 'second'].map(sourceEventStore => ({ sourceEventStore, eventTypes: [new EventTypeId('event')] })));

        const [first, second] = await Promise.all(add.mock.results.map(result => result.value));
        expect(first).toMatchObject({
            EventTypes: [{ Id: 'event' }],
            NamedTags: [{ Name: 'audience', Value: 'one' }, { Name: 'audience', Value: 'two' }]
        });
        expect(second.NamedTags).toBeUndefined();
    });

    it.each([
        { reason: 'replace a constrained subscription', constrained: true, error: ImplicitSubscriptionIsConstrained },
        { reason: 'narrow an unfiltered subscription', constrained: false, error: Error }
    ])('writes nothing when a later audience filter would $reason', async ({ constrained, error }) => {
        const kernel = new a_kernel_replacing_subscriptions_by_id();
        const existing = new EventStoreSubscriptionDefinition(
            new EventStoreSubscriptionId('second'), 'second',
            [new EventType(new EventTypeId('already-forwarded'), EventTypeGeneration.first, false)],
            constrained, constrained ? ['namedTags'] : undefined
        );
        kernel.definitions.set('second', existing);
        const subscribe = vi.spyOn(kernel.subscriptions, 'subscribe');
        const implicit = new ImplicitSubscriptions(kernel.subscriptions, { first: ['one'], second: ['two'] });

        const replacing = implicit.replace('observers', ['first', 'second'].map(sourceEventStore => ({
            sourceEventStore, eventTypes: [new EventTypeId('event')]
        })));

        await expect(replacing).rejects.toBeInstanceOf(error);
        expect(subscribe).not.toHaveBeenCalled();
    });
});
