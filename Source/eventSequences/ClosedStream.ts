// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { ClosedStreamOrigin } from './ClosedStreamOrigin.js';
import type { ClosedStreamScope } from './ClosedStreamScope.js';
import type { EventSequenceNumber } from './EventSequenceNumber.js';

/** A closure recorded in an event sequence. */
export interface ClosedStream {
    scope: ClosedStreamScope;
    origin: ClosedStreamOrigin;
    /** The owning constraint, absent for manual closures. */
    closedBy?: string;
    sequenceNumber: EventSequenceNumber;
    /** The closure time, absent for legacy rows. */
    closedAt?: Date;
}
