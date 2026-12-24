// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Describes why the kernel refused to record what an application needs from a source event store. */
export enum ImplicitSubscriptionRefusal {
    /** The source or target event store is reserved for the kernel. */
    kernelOwnedEventStore = 0,

    /** The kernel does not accept the owner name the client derived from the program identifier. */
    invalidOwner = 1,

    /** The existing subscription does not have the configured audience filter. */
    constrained = 2,

    /** The existing subscription pins another generation of an event type. */
    conflictingPin = 3,

    /** Other clients kept changing the subscription at the same time. */
    contended = 4,

    /** The subscription names no event types. */
    noEventTypes = 5,

    /** The kernel gave a reason this client does not know. */
    unknown = 6
}
