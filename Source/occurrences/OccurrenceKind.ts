// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Identifies the source of an occurrence, outside the domain event log. */
export enum OccurrenceKind {
    /** Recorded by an application. */
    application = 0,

    /** Materialized from a UTC schedule. */
    schedule = 1,

    /** Starts a logical activation. */
    startup = 2,

    /** Ends a logical activation. */
    shutdown = 3
}
