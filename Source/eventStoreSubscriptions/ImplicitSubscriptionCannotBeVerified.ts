// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The exception that is thrown when the client may not read the subscriptions of the target store, so it cannot keep what
 * other clients need when it sends the implicit subscription, and sends nothing.
 */
export class ImplicitSubscriptionCannotBeVerified extends Error {
    /**
     * Initializes a new instance of {@link ImplicitSubscriptionCannotBeVerified}.
     * @param sourceEventStore - The source store the implicit subscription reads, which is also its identifier.
     * @param cause - Why the subscriptions could not be read.
     */
    constructor(readonly sourceEventStore: string, cause: unknown) {
        super(`The implicit subscription to '${sourceEventStore}' was not sent: without read access to the subscriptions of the target store, the client cannot keep the event types other clients need. Grant the client Read on the target store.`, { cause });
        this.name = 'ImplicitSubscriptionCannotBeVerified';
    }
}
