// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Represents whether an event store subscription listens to its event types, as reported by
 * {@link IEventStoreSubscriptions.waitUntilReady}.
 */
export enum EventStoreSubscriptionReadiness {
    /** The subscription listens to its event types; events appended to the source from now on reach it. */
    Ready = 0,

    /** The subscription did not listen to its event types within the wait. */
    NotReady = 1,

    /** The kernel cannot report readiness because it predates the readiness check. This does not mean the subscription is ready. */
    Unknown = 2
}
