// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { BinaryWriter } from '@bufbuild/protobuf/wire';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { EventTypeId } from '../../events/EventTypeId.js';
import type { IEventTypes } from '../../events/index.js';
import type { ChronicleLogEntry } from '../../logging/ChronicleLogEntry.js';
import { ChronicleLogLevel } from '../../logging/ChronicleLogLevel.js';
import { IEnumerableEventStoreSubscriptionDefinitionMessage } from '../contracts.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';
import { ImplicitSubscriptions } from '../ImplicitSubscriptions.js';

type Constraint = (definition: BinaryWriter) => void;

// Field numbers of EventStoreSubscriptionDefinition in the kernel's observation_eventstoresubscriptions.proto.
const namedTag: Constraint = definition => definition.uint32(42).fork().uint32(10).string('region').uint32(18).string('eu').join();
const pinnedDelivery: Constraint = definition => definition.uint32(32).int32(1);
const sourceNamespace: Constraint = definition => definition.uint32(50).string('tenant-a');

/** What GetSubscriptions answers on the wire: one subscription to 'other' forwarding 'filtered', narrowed by the constraint. */
function existingOnTheWire(constrain: Constraint) {
    const writer = new BinaryWriter();
    const definition = writer.uint32(10).fork();
    definition.uint32(10).string('other').uint32(18).string('other');
    definition.uint32(26).fork().uint32(10).string('filtered').uint32(16).uint32(2).join();
    constrain(definition);
    definition.join();
    return IEnumerableEventStoreSubscriptionDefinitionMessage.decode(writer.finish());
}

describe('when the existing subscription is constrained', () => {
    it.each([
        { constraint: 'a named-tag filter', constrain: namedTag },
        { constraint: 'pinned generation delivery', constrain: pinnedDelivery },
        { constraint: 'source namespaces', constrain: sourceNamespace }
    ])('should send only what this client needs and warn once, instead of forwarding its event types without $constraint', async ({ constrain }) => {
        const add = vi.fn().mockResolvedValue({});
        const getSubscriptions = vi.fn().mockResolvedValue(existingOnTheWire(constrain));
        const connection = { eventStoreSubscriptions: { add, getSubscriptions } } as unknown as ChronicleConnection;
        const entries: ChronicleLogEntry[] = [];
        const implicit = new ImplicitSubscriptions(new EventStoreSubscriptions({ hasFor: () => false } as unknown as IEventTypes, 'store', connection), { log: entry => entries.push(entry) });
        const pass = () => implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('known')] }]);

        await pass();
        await pass();

        expect(add.mock.calls.map(([request]) => request.Subscriptions[0].EventTypes.map((type: { Id: string }) => type.Id))).toEqual([['known'], ['known']]);
        const warnings = entries.filter(entry => entry.level === ChronicleLogLevel.Warn);
        expect(warnings.map(warning => warning.attributes)).toEqual([{ sourceEventStore: 'other' }]);
    });
});
