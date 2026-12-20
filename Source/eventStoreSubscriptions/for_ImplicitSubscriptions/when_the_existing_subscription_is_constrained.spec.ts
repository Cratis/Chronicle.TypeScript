// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { BinaryWriter } from '@bufbuild/protobuf/wire';
import { describe, expect, it, vi } from 'vitest';
import type { ChronicleConnection } from '../../connection/index.js';
import { EventTypeId } from '../../events/EventTypeId.js';
import type { IEventTypes } from '../../events/index.js';
import { IEnumerableEventStoreSubscriptionDefinitionMessage } from '../contracts.js';
import { EventStoreSubscriptions } from '../EventStoreSubscriptions.js';
import { ImplicitSubscriptionIsConstrained } from '../ImplicitSubscriptionIsConstrained.js';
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
        { constraint: 'namedTags', constrain: namedTag },
        { constraint: 'pinnedGenerationDelivery', constrain: pinnedDelivery },
        { constraint: 'sourceNamespaces', constrain: sourceNamespace }
    ])('should refuse to replace it instead of dropping $constraint', async ({ constraint, constrain }) => {
        const add = vi.fn().mockResolvedValue({});
        const getSubscriptions = vi.fn().mockResolvedValue(existingOnTheWire(constrain));
        const connection = { eventStoreSubscriptions: { add, getSubscriptions } } as unknown as ChronicleConnection;
        const implicit = new ImplicitSubscriptions(new EventStoreSubscriptions({ hasFor: () => false } as unknown as IEventTypes, 'store', connection));

        const replacing = implicit.replace('pass:Default', [{ sourceEventStore: 'other', eventTypes: [new EventTypeId('known')] }]);

        await expect(replacing).rejects.toMatchObject({ constructor: ImplicitSubscriptionIsConstrained, sourceEventStore: 'other', constraints: [constraint] });
        expect(add).not.toHaveBeenCalled();
    });
});
