// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { eventType, type IEventTypes } from '../../events/index.js';
import { EventTypeId } from '../../events/EventTypeId.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';

@eventType('known-first')
class KnownFirst {}

@eventType('known-second')
class KnownSecond {}

const known: Record<string, Function> = { 'known-first': KnownFirst, 'known-second': KnownSecond };

function subscribedTo(existing: string[], needed: string[]) {
    const add = vi.fn().mockResolvedValue({});
    const getSubscriptions = vi.fn().mockResolvedValue({
        items: [{ Identifier: 'other', SourceEventStore: 'other', EventTypes: existing.map(Id => ({ Id, Generation: 1, Tombstone: false })) }]
    });
    const connection = { eventStoreSubscriptions: { add, getSubscriptions } } as unknown as ChronicleConnection;
    const eventTypes = {
        all: Object.values(known),
        hasFor: (id: EventTypeId) => id.value in known,
        getTypeFor: (id: EventTypeId) => known[id.value]
    } as unknown as IEventTypes;
    const implicit = new ImplicitSubscriptions(new EventStoreSubscriptions(eventTypes, 'store', connection));
    return { add, sending: implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: needed.map(id => new EventTypeId(id)) }]) };
}

describe('when a source store needed without specific event types is already subscribed', () => {
    it.each([
        { existing: ['remote-only'], needed: [], sent: ['known-first', 'known-second', 'remote-only'] },
        { existing: [], needed: ['known-first'], sent: ['known-first'] }
    ])('should send every event type this client knows with those the kernel has ($existing)', async ({ existing, needed, sent }) => {
        const { add, sending } = subscribedTo(existing, needed);
        await sending;

        expect(add).toHaveBeenCalledWith({
            TargetEventStore: 'store',
            Subscriptions: [{ Identifier: 'other', SourceEventStore: 'other', EventTypes: sent.map(Id => ({ Id, Generation: 1, Tombstone: false })) }]
        });
    });
});
