// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The event stream, and optionally the event source type, that seeded events are written to.
 * Seeding with a route needs a kernel that supports seeding routing; see {@link EventSeedingRoutingNotSupported}.
 */
export interface EventSeedingRouting {
    /** The event stream type the seeded events belong to. */
    readonly eventStreamType: string;

    /** The event stream identifier the seeded events belong to. */
    readonly eventStreamId: string;

    /** Optional event source type. Defaults to the default event source type. */
    readonly eventSourceType?: string;
}
