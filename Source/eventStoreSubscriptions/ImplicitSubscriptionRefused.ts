// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventStoreSubscriptionConstraint } from './EventStoreSubscriptionDefinition.js';

/** Why the kernel refused to record what an application needs from a source event store. */
export type ImplicitSubscriptionRefusal =
    'kernelOwnedEventStore' | 'invalidOwner' | 'constrained' | 'conflictingPin' | 'contended' | 'noEventTypes' | 'unknown';

const descriptions: Record<ImplicitSubscriptionRefusal, string> = {
    kernelOwnedEventStore: 'the source or target event store is reserved for the kernel',
    invalidOwner: 'the program identifier, together with the projection identifier for a projection registered at runtime, is longer than the kernel accepts',
    constrained: 'the existing subscription does not have the configured audience filter',
    conflictingPin: 'the existing subscription pins another generation of an event type',
    contended: 'other clients kept changing the subscription at the same time',
    noEventTypes: 'it names no event types',
    unknown: 'the kernel gave a reason this client does not know'
};

/**
 * The exception that is thrown when the kernel refuses to record what this application needs from a source event store.
 * Nothing is overwritten.
 */
export class ImplicitSubscriptionRefused extends Error {
    /**
     * Initializes a new instance of {@link ImplicitSubscriptionRefused}.
     * @param sourceEventStore - The source store the implicit subscription reads, which is also its identifier.
     * @param refusal - Why the kernel refused.
     * @param constraints - The constraints that differ from the existing subscription; empty when there are none.
     */
    constructor(readonly sourceEventStore: string, readonly refusal: ImplicitSubscriptionRefusal, readonly constraints: readonly EventStoreSubscriptionConstraint[] = []) {
        super(`The kernel refused the implicit subscription to '${sourceEventStore}': ${descriptions[refusal]}.`);
        this.name = 'ImplicitSubscriptionRefused';
    }
}
