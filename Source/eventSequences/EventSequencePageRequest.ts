// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventSequenceNumber } from './EventSequenceNumber.js';
import type { EventSequenceFilter } from './EventSequenceFilter.js';
import type { EventSequenceReadDirection } from './EventSequenceReadDirection.js';

/** A bounded page of an event sequence. */
export interface EventSequencePageRequest {
    /** Inclusive start, in the chosen direction. */
    from?: EventSequenceNumber;
    /** Maximum number of events to return, between 1 and 1000. */
    count: number;
    /** Read forward by default. */
    direction?: EventSequenceReadDirection;
    /** Inclusive end, in the chosen direction. */
    until?: EventSequenceNumber;
    filter?: EventSequenceFilter;
}
