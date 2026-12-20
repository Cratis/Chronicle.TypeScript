// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { ClosedStreamDimensions } from '../../eventSequences/ClosedStreamDimensions.js';

/** Options for an event-owned stream closure. */
export interface ClosesStreamOptions {
    /** Dimensions to close; defaults to event source ID, stream type and stream ID. */
    dimensions?: ClosedStreamDimensions;
    /** Tracked payload property supplying the stream ID on closing and reopening events. Implies the stream ID dimension. */
    eventStreamIdFrom?: string;
    /** Event types that reopen the exact scope owned by this constraint. */
    reopenedBy?: Constructor[];
    /** Owning constraint name; defaults to the declaring class name. */
    name?: string;
    /** Sequence IDs to apply the declaration to. Omit or leave empty to apply to every sequence. */
    eventSequences?: string[];
}
