// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { Tag } from '../events/index.js';

/** Filters applied before ordering and limiting a page. Omitted filters do not narrow the read. */
export interface EventSequenceFilter {
    eventSourceId?: string;
    eventSourceType?: string;
    eventStreamType?: string;
    eventStreamId?: string;
    eventTypes?: Constructor[];
    /** Match any of the supplied tags. */
    tags?: ReadonlyArray<string | Tag>;
}
