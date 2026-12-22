// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { beforeEach, chai, describe, it } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { EventTypeId, type IEventTypes } from '../../events/index.js';
import type { ChronicleLogEntry } from '../../logging/ChronicleLogEntry.js';
import type { AddEventStoreSubscriptions } from '../contracts.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';
import type { IEventStoreSubscriptionBuilder } from '../IEventStoreSubscriptionBuilder.js';

chai.should();

async function subscribing(configure?: (builder: IEventStoreSubscriptionBuilder) => void) {
    const added: AddEventStoreSubscriptions[] = [];
    const entries: ChronicleLogEntry[] = [];
    const connection = {
        eventStoreSubscriptions: { add: async (request: AddEventStoreSubscriptions) => { added.push(request); } },
        logger: { log: (entry: ChronicleLogEntry) => entries.push(entry) }
    } as unknown as ChronicleConnection;
    const eventTypes = { all: [], hasFor: () => false } as unknown as IEventTypes;
    await new EventStoreSubscriptions(eventTypes, 'target-store', connection).subscribe('orders', 'source-store', configure);
    return { added, warnings: entries.filter(entry => entry.level === 'warn') };
}

describe('when subscribing without event types and none are known', () => {
    let result: Awaited<ReturnType<typeof subscribing>>;

    beforeEach(async () => {
        result = await subscribing();
    });

    it('should log one warning', () => result.warnings.should.have.lengthOf(1));
    it('should identify the subscription in the warning', () => result.warnings[0].attributes.should.include({
        targetEventStore: 'target-store', subscriptionId: 'orders', sourceEventStore: 'source-store'
    }));
    it('should still register the subscription', () => result.added.should.deep.equal([{
        TargetEventStore: 'target-store',
        Subscriptions: [{ Identifier: 'orders', SourceEventStore: 'source-store', EventTypes: [] }]
    }]));
});

describe('when subscribing with an event type', () => {
    let result: Awaited<ReturnType<typeof subscribing>>;

    beforeEach(async () => {
        result = await subscribing(builder => builder.withEventType(new EventTypeId('order-placed')));
    });

    it('should not log a warning', () => result.warnings.should.be.empty);
    it('should register the subscription', () => result.added.should.have.lengthOf(1));
});
