// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The exception that is thrown when the identifier of an implicit subscription names a subscription that reads another
 * source store, so the implicit one cannot be registered without replacing it.
 */
export class ImplicitSubscriptionIdentifierInUse extends Error {
    /**
     * Initializes a new instance of {@link ImplicitSubscriptionIdentifierInUse}.
     * @param sourceEventStore - The source store the implicit subscription reads, which is also its identifier.
     * @param existingSourceEventStore - The source store the subscription with that identifier reads; empty when it is not known.
     */
    constructor(readonly sourceEventStore: string, readonly existingSourceEventStore: string = '') {
        const existing = existingSourceEventStore ? `'${existingSourceEventStore}'` : 'another event store';
        super(`The implicit subscription to '${sourceEventStore}' has the identifier '${sourceEventStore}', which already names a subscription reading ${existing}. Rename that subscription so it is not replaced.`);
        this.name = 'ImplicitSubscriptionIdentifierInUse';
    }
}
