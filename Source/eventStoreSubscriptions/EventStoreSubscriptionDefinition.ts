// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventType } from '../events/index.js';
import { EventStoreSubscriptionId } from './EventStoreSubscriptionId.js';

/**
 * Represents a definition of an event store subscription.
 */
export class EventStoreSubscriptionDefinition {
    constructor(
        readonly id: EventStoreSubscriptionId,
        readonly sourceEventStore: string,
        readonly eventTypes: EventType[],
        /** Whether the kernel narrows what it forwards by named tags, source namespaces or pinned generation delivery. */
        readonly isConstrained: boolean = false
    ) {}
}
