// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, describe, expect, it } from 'vitest';
import { eventType, EventTypeId } from '../../../events/index.js';
import { a_kernel_taking_contributions } from '../given/a_kernel_taking_contributions.js';

const from = (sourceEventStore: string, ...ids: string[]) => ({ sourceEventStore, eventTypes: ids.map(id => new EventTypeId(id)) });

@eventType('known-first')
class KnownFirst {}

@eventType('known-second')
class KnownSecond {}

describe('when the kernel takes contributions and registration passes subscribe', () => {
    let kernel: a_kernel_taking_contributions;

    beforeEach(() => { kernel = new a_kernel_taking_contributions(); });

    it('should keep the event types of clients with different owners, without reading the target store', async () => {
        const [orders, shipping] = [kernel.aClient('orders'), kernel.aClient('shipping')];

        await Promise.all([orders.replace('pass:Default', [from('other', 'placed')]), shipping.replace('pass:Default', [from('other', 'shipped')])]);

        expect(kernel.contributionsOf('other')).toEqual({ orders: ['placed'], shipping: ['shipped'] });
        expect(kernel.getSubscriptions).not.toHaveBeenCalled();
        expect(kernel.add).not.toHaveBeenCalled();
    });

    it('should contribute the union of all namespaces', async () => {
        const client = kernel.aClient('orders');

        await client.replace('pass:tenant-a', [from('other', 'first')]);
        await client.replace('pass:tenant-b', [from('other', 'second')]);

        expect(kernel.contributionsOf('other')).toEqual({ orders: ['first', 'second'] });
    });

    it('should contribute every event type the client knows when a pass names none', async () => {
        await kernel.aClient('orders', { knownEventTypes: [KnownFirst, KnownSecond] }).replace('pass:Default', [from('other')]);

        expect(kernel.contributionsOf('other')).toEqual({ orders: ['known-first', 'known-second'] });
    });

    it('should contribute the configured audiences as the filter', async () => {
        await kernel.aClient('orders', { audiences: { other: [' one ', 'two', 'one'] } }).replace('pass:Default', [from('other', 'placed')]);

        expect(kernel.subscriptions.get('other')?.tags).toEqual([{ Name: 'audience', Value: 'one' }, { Name: 'audience', Value: 'two' }]);
    });

    it('should contribute the pass and the runtime projections again after the kernel lost them', async () => {
        const client = kernel.aClient('orders');
        await client.replace('pass:Default', [from('other', 'planned')]);
        await client.registerWith('runtime:Default/late', [from('other', 'late')], async () => undefined, 'late');
        kernel.subscriptions.clear();

        await client.replace('pass:Default', [from('other', 'planned')]);

        expect(kernel.contributionsOf('other')).toEqual({ orders: ['planned'], 'orders/projection/late': ['late'] });
    });
});
