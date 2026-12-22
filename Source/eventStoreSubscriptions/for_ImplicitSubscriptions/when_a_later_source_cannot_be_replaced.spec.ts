// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import { EventTypeId } from '../../events/index.js';
import { EventStoreSubscriptionDefinition } from '../EventStoreSubscriptionDefinition.js';
import { EventStoreSubscriptionId } from '../EventStoreSubscriptionId.js';
import { ImplicitSubscriptionIdentifierInUse } from '../ImplicitSubscriptionIdentifierInUse.js';
import { ImplicitSubscriptionIsConstrained } from '../ImplicitSubscriptionIsConstrained.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

describe('when a later source store of one send cannot be replaced', () => {
    it.each([
        { reason: 'it is constrained', existing: new EventStoreSubscriptionDefinition(new EventStoreSubscriptionId('second'), 'second', [], true, ['namedTags']), error: ImplicitSubscriptionIsConstrained },
        { reason: 'its identifier reads another store', existing: new EventStoreSubscriptionDefinition(new EventStoreSubscriptionId('second'), 'elsewhere', []), error: ImplicitSubscriptionIdentifierInUse }
    ])('should send nothing for the earlier source either when $reason', async ({ existing, error }) => {
        const kernel = new a_kernel_replacing_subscriptions_by_id();
        kernel.definitions.set('second', existing);
        const subscribe = vi.spyOn(kernel.subscriptions, 'subscribe');
        const implicit = new ImplicitSubscriptions(kernel.subscriptions);

        const replacing = implicit.replace('pass:Default', [
            { sourceEventStore: 'first', eventTypes: [new EventTypeId('known')] },
            { sourceEventStore: 'second', eventTypes: [new EventTypeId('known')] }
        ]);

        await expect(replacing).rejects.toBeInstanceOf(error);
        expect(subscribe).not.toHaveBeenCalled();
    });
});
