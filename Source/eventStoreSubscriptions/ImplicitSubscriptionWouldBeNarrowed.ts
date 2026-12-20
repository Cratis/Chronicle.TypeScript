// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The configured audience would narrow an implicit subscription that already forwards unfiltered events. */
export class ImplicitSubscriptionWouldBeNarrowed extends Error {
    /**
     * Initializes a new instance of {@link ImplicitSubscriptionWouldBeNarrowed}.
     * @param sourceEventStore - The source event store the implicit subscription reads, which is also its identifier.
     */
    constructor(readonly sourceEventStore: string) {
        super(`Adding an audience filter would narrow the existing subscription to '${sourceEventStore}', so it was not replaced.`);
        this.name = 'ImplicitSubscriptionWouldBeNarrowed';
    }
}
