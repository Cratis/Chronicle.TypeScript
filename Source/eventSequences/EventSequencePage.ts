// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { AppendedEvent } from '../events/index.js';
import type { EventSequenceNumber } from './EventSequenceNumber.js';

/** A page of events in the requested order. */
export interface EventSequencePage {
    readonly events: AppendedEvent[];
    /** Inclusive start of the next page, if there is one. */
    readonly next?: EventSequenceNumber;
    readonly hasMore: boolean;
}
