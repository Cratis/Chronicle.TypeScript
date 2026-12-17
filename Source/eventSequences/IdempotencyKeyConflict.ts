// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventType } from '../events/EventType.js';
import type { EventTypeGeneration } from '../events/EventTypeGeneration.js';
import type { EventSequenceNumber } from './EventSequenceNumber.js';
import type { IdempotencyConflictReason } from './IdempotencyConflictReason.js';

/** A key already identifies an event that does not match this append, or cannot be compared with it. */
export interface IdempotencyKeyConflict {
    readonly key: string;
    readonly existingSequenceNumber: EventSequenceNumber;
    readonly storedEventType: EventType;
    readonly requestedGeneration: EventTypeGeneration;
    readonly reason: IdempotencyConflictReason;
}
