// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EventType } from '../events/index.js';
import type { NamedTag } from '../events/NamedTag.js';
import { EventStoreSubscriptionId } from './EventStoreSubscriptionId.js';

/** A way the kernel narrows what a subscription forwards beyond its event types. */
export type EventStoreSubscriptionConstraint = 'namedTags' | 'sourceNamespaces' | 'pinnedGenerationDelivery';

/**
 * Represents a definition of an event store subscription.
 */
export class EventStoreSubscriptionDefinition {
    constructor(
        readonly id: EventStoreSubscriptionId,
        readonly sourceEventStore: string,
        readonly eventTypes: EventType[],
        /** Whether the kernel narrows what it forwards by named tags, source namespaces or pinned generation delivery. */
        readonly isConstrained: boolean = false,
        /** The constraints that narrow what the kernel forwards, when known. */
        readonly constraints?: readonly EventStoreSubscriptionConstraint[],
        /** The exact named-tag filter read from the kernel, when available. */
        readonly namedTags?: readonly Pick<NamedTag, 'name' | 'value'>[]
    ) {}
}
