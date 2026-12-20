// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { EventTypeId, type IEventTypes } from '../../events/index.js';
import { AddEventStoreSubscriptionsMessage, type AddEventStoreSubscriptions } from '../contracts.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';

describe('when an implicit subscription has configured audiences', () => {
    it('sends the normalized alternatives as named-tag filters for the configured source only', async () => {
        const add = vi.fn((request: AddEventStoreSubscriptions) => {
            const bytes = AddEventStoreSubscriptionsMessage.encode(request).finish();
            return Promise.resolve(AddEventStoreSubscriptionsMessage.decode(bytes).Subscriptions[0]);
        });
        const connection = { getKernelVersion: async () => '19.258.0', eventStoreSubscriptions: { add, getSubscriptions: async () => ({ items: [] }) } } as unknown as ChronicleConnection;
        const subscriptions = new EventStoreSubscriptions({ hasFor: () => false } as unknown as IEventTypes, 'target', connection);
        const implicit = new ImplicitSubscriptions(subscriptions, undefined, { first: [' one ', '', 'two', 'one'] });
        await implicit.replace('observers', ['first', 'second'].map(sourceEventStore => ({ sourceEventStore, eventTypes: [new EventTypeId('event')] })));

        const [first, second] = await Promise.all(add.mock.results.map(result => result.value));
        expect(first.NamedTags).toEqual([{ Name: 'audience', Value: 'one' }, { Name: 'audience', Value: 'two' }]);
        expect(second.NamedTags).toBeUndefined();
    });
});
