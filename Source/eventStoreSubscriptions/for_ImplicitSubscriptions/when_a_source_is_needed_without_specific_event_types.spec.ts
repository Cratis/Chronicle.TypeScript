// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import type { IEventStoreSubscriptionBuilder } from '../IEventStoreSubscriptionBuilder.js';
import type { IEventStoreSubscriptions } from '../IEventStoreSubscriptions.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';

describe('when a source store is needed without specific event types', () => {
    it('should subscribe to it rather than remove its subscription', async () => {
        const withEventType = vi.fn();
        const subscriptions = {
            subscribe: vi.fn(async (_id: string, _source: string, configure?: (builder: IEventStoreSubscriptionBuilder) => void) => {
                configure?.({ withEventType } as unknown as IEventStoreSubscriptionBuilder);
            }),
            unsubscribe: vi.fn(async () => undefined),
            getAll: vi.fn(async () => [])
        };
        const implicit = new ImplicitSubscriptions(subscriptions as unknown as IEventStoreSubscriptions);

        await implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [] }]);

        expect(subscriptions.subscribe).toHaveBeenCalledWith('other', 'other', expect.any(Function));
        expect(withEventType).not.toHaveBeenCalled();
        expect(subscriptions.unsubscribe).not.toHaveBeenCalled();
    });
});
