// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventStoreSubscriptionConstraint } from './EventStoreSubscriptionDefinition.js';

const descriptions: Record<EventStoreSubscriptionConstraint, string> = {
    namedTags: 'named tags',
    sourceNamespaces: 'source namespaces',
    pinnedGenerationDelivery: 'pinned generation delivery'
};

/**
 * The exception that is thrown when the subscription an implicit one would replace is constrained in a way a client cannot
 * express, so replacing it would drop the constraint and the event types it forwards for other clients.
 */
export class ImplicitSubscriptionIsConstrained extends Error {
    /**
     * Initializes a new instance of {@link ImplicitSubscriptionIsConstrained}.
     * @param sourceEventStore - The source store the implicit subscription reads, which is also its identifier.
     * @param constraints - The constraints of the existing subscription; empty when they are not known.
     */
    constructor(readonly sourceEventStore: string, readonly constraints: readonly EventStoreSubscriptionConstraint[] = []) {
        const described = constraints.length > 0
            ? constraints.map(constraint => descriptions[constraint]).join(', ')
            : 'named tags, source namespaces or pinned generation delivery';
        super(`The subscription to '${sourceEventStore}' is constrained by ${described}, which the implicit subscription cannot express, so it was not replaced. Register the constrained subscription under another identifier (see Cratis/Chronicle#6547).`);
        this.name = 'ImplicitSubscriptionIsConstrained';
    }
}
