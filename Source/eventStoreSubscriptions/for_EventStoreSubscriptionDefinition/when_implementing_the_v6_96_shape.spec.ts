// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expectTypeOf, it } from 'vitest';
import type { EventStoreSubscriptionDefinition } from '../EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from '../EventStoreSubscriptionId.js';
import type { IEventStoreSubscriptions } from '../IEventStoreSubscriptions.js';

// Custom subscriptions written against v6.96.0 return definitions without constraints. Compiled under --strict by
// test:standard-types, so a required constraints property would fail here.
const definition: EventStoreSubscriptionDefinition = { id: new EventStoreSubscriptionId('other'), sourceEventStore: 'other', eventTypes: [], isConstrained: false };
const getAll: IEventStoreSubscriptions['getAll'] = async () => [definition];

describe('when implementing an event store subscription definition as of v6.96.0', () => {
    it('should still type-check without constraints', () => {
        expectTypeOf(getAll).toBeFunction();
    });
});
