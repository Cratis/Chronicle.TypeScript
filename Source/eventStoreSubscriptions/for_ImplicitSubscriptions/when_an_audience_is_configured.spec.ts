// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { EventTypeId, type IEventTypes } from '../../events/index.js';
import { AddEventStoreSubscriptionsMessage, type AddEventStoreSubscriptions, type EventStoreSubscriptionDefinitionContract } from '../contracts.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';
import { ImplicitSubscriptionIsConstrained } from '../ImplicitSubscriptionIsConstrained.js';
import { ImplicitSubscriptionWouldBeNarrowed } from '../index.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';

const forType = (sourceEventStore: string, type: string) => ({ sourceEventStore, eventTypes: [new EventTypeId(type)] });
const audience = (Value: string) => ({ Name: 'audience', Value });

function a_kernel(kernelVersion = '19.258.0') {
    const definitions = new Map<string, EventStoreSubscriptionDefinitionContract>();
    const add = vi.fn(async (request: AddEventStoreSubscriptions) => {
        const bytes = AddEventStoreSubscriptionsMessage.encode(request).finish();
        for (const definition of AddEventStoreSubscriptionsMessage.decode(bytes).Subscriptions) {
            definitions.set(definition.Identifier, definition);
        }
    });
    const getKernelVersion = vi.fn(async () => kernelVersion);
    const connection = {
        getKernelVersion,
        eventStoreSubscriptions: { add, getSubscriptions: async () => ({ items: [...definitions.values()] }) }
    } as unknown as ChronicleConnection;
    const subscriptions = new EventStoreSubscriptions({ hasFor: () => false } as unknown as IEventTypes, 'target', connection);
    return { add, definitions, getKernelVersion, subscriptions };
}

describe('when an implicit subscription has configured audiences', () => {
    it('checks kernel support once and sends the normalized alternatives only to the configured sources', async () => {
        const kernel = a_kernel();
        const implicit = new ImplicitSubscriptions(kernel.subscriptions, { second: [' one ', '', 'two', 'one'], third: ['three'] });
        await implicit.replace('observers', ['first', 'second', 'third'].map(source => forType(source, 'recipient-notified')));

        expect(kernel.getKernelVersion).toHaveBeenCalledTimes(1);
        expect(kernel.definitions.get('first')?.NamedTags).toBeUndefined();
        expect(kernel.definitions.get('second')).toMatchObject({
            EventTypes: [{ Id: 'recipient-notified' }], NamedTags: [audience('one'), audience('two')]
        });
        expect(kernel.definitions.get('third')?.NamedTags).toEqual([audience('three')]);
    });

    it('widens the event types on a second replace without changing its audience set', async () => {
        const kernel = a_kernel();
        const implicit = new ImplicitSubscriptions(kernel.subscriptions, { source: [' one ', 'two', '', 'one'] });
        await implicit.replace('observers', [forType('source', 'delivery-requested')]);
        kernel.definitions.get('source')!.NamedTags!.reverse();

        await implicit.replace('observers', [forType('source', 'recipient-notified')]);

        expect(kernel.definitions.get('source')).toMatchObject({
            EventTypes: [{ Id: 'delivery-requested' }, { Id: 'recipient-notified' }], NamedTags: [audience('one'), audience('two')]
        });
    });

    it.each([
        { reason: 'a different audience set', existing: { NamedTags: [audience('two'), audience('other')] } },
        { reason: 'a non-audience tag', existing: { NamedTags: [audience('two'), { Name: 'region', Value: 'two' }] } },
        { reason: 'a source namespace restriction', existing: { NamedTags: [audience('two')], SourceNamespaces: ['namespace'] } },
        { reason: 'pinned generation delivery', existing: { NamedTags: [audience('two')], GenerationDelivery: 1 } }
    ])('writes nothing when a later source has $reason', async ({ existing }) => {
        const kernel = a_kernel();
        kernel.definitions.set('second', { Identifier: 'second', SourceEventStore: 'second', EventTypes: [], ...existing });
        const implicit = new ImplicitSubscriptions(kernel.subscriptions, { first: ['one'], second: ['two'] });

        await expect(implicit.replace('observers', ['first', 'second'].map(source => forType(source, 'recipient-notified'))))
            .rejects.toBeInstanceOf(ImplicitSubscriptionIsConstrained);
        expect(kernel.add).not.toHaveBeenCalled();
    });

    it('reports the source and writes nothing when an audience would narrow an unfiltered subscription', async () => {
        const kernel = a_kernel();
        kernel.definitions.set('second', {
            Identifier: 'second', SourceEventStore: 'second', EventTypes: [{ Id: 'delivery-requested', Generation: 1, Tombstone: false }]
        });
        const implicit = new ImplicitSubscriptions(kernel.subscriptions, { first: ['one'], second: ['two'] });

        const replacing = implicit.replace('observers', ['first', 'second'].map(source => forType(source, 'recipient-notified')));
        await expect(replacing).rejects.toBeInstanceOf(ImplicitSubscriptionWouldBeNarrowed);
        await expect(replacing).rejects.toHaveProperty('sourceEventStore', 'second');
        expect(kernel.add).not.toHaveBeenCalled();
    });

    it('writes nothing on an unsupported kernel even when the first source needs no filter', async () => {
        const kernel = a_kernel('19.130.0');
        const implicit = new ImplicitSubscriptions(kernel.subscriptions, { second: ['two'] });

        await expect(implicit.replace('observers', ['first', 'second'].map(source => forType(source, 'recipient-notified'))))
            .rejects.toThrow();
        expect(kernel.add).not.toHaveBeenCalled();
    });
});
