// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ConcurrencyViolation as WireConcurrencyViolation } from '@cratis/chronicle.contracts';
import type { ConcurrencyViolation } from './ConcurrencyViolation.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';

/** Maps a kernel concurrency violation to its client representation. */
export function mapConcurrencyViolation(violation: Partial<WireConcurrencyViolation>): ConcurrencyViolation {
    return {
        eventSourceId: violation.EventSourceId ?? '',
        expectedSequenceNumber: new EventSequenceNumber(violation.ExpectedSequenceNumber ?? 0n),
        actualSequenceNumber: new EventSequenceNumber(violation.ActualSequenceNumber ?? 0n)
    };
}
