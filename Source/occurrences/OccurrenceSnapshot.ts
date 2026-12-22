// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { OccurrenceKind } from './OccurrenceKind.js';
import type { OccurrenceState } from './OccurrenceState.js';

/** The durable delivery state of an occurrence. */
export interface OccurrenceSnapshot {
    /** The occurrence identity. */
    readonly id: string;

    /** The trigger the occurrence was recorded for. */
    readonly trigger: string;

    /** Where the occurrence came from. */
    readonly kind: OccurrenceKind;

    /** The recorded plaintext JSON payload. */
    readonly payload: unknown;

    /** The trigger schema revision the payload was admitted under. */
    readonly schemaRevision: bigint;

    /** When the occurrence was recorded. */
    readonly recordedAt: Date;

    /** When a scheduled occurrence is due, or undefined. */
    readonly due?: Date;

    /** Where the occurrence is in its delivery. */
    readonly state: OccurrenceState;

    /** How many delivery attempts have been made. */
    readonly attempts: number;

    /** The fencing epoch of the latest lease. */
    readonly epoch: bigint;

    /** When the current lease expires, or undefined. */
    readonly leaseExpiry?: Date;

    /** The most recent delivery failure, or undefined. */
    readonly lastError?: string;

    /** When the next delivery attempt is due after a failure, or undefined. */
    readonly nextAttempt?: Date;
}
