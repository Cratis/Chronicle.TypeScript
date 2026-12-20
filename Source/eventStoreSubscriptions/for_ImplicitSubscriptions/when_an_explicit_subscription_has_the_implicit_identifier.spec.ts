// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it } from 'vitest';
import { EventTypeId } from '../../events/index.js';
import { ImplicitSubscriptionIdentifierInUse } from '../ImplicitSubscriptionIdentifierInUse.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';
import { a_kernel_replacing_subscriptions_by_id } from './given/a_kernel_replacing_subscriptions_by_id.js';

describe('when an explicit subscription has the identifier of an implicit one', () => {
    it('should keep the explicit subscription and fail instead of replacing it', async () => {
        const kernel = new a_kernel_replacing_subscriptions_by_id();
        await kernel.subscriptions.subscribe('other', 'elsewhere', builder => builder.withEventType(new EventTypeId('explicit')));
        const implicit = new ImplicitSubscriptions(kernel.subscriptions);

        const replacing = implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('implicit')] }]);

        await expect(replacing).rejects.toBeInstanceOf(ImplicitSubscriptionIdentifierInUse);
        expect(kernel.definitions.get('other')?.sourceEventStore).toBe('elsewhere');
        expect(kernel.eventTypesOf('other')).toEqual(['explicit']);
    });
});
