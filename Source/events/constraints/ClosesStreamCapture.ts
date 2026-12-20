// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ClosedStreamDimensions } from '../../eventSequences/ClosedStreamDimensions.js';

/** The compiled definition of an event-owned closure. */
export interface ClosesStreamCapture {
    eventTypeIds: string[];
    dimensions: ClosedStreamDimensions;
    reopenedByEventTypeIds: string[];
    eventStreamIdFrom?: string;
}
