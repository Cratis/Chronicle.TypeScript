// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventTagContext } from './EventTagContext.js';
import type { NamedTag } from './NamedTag.js';

/** Contributes named tags to an event before it is appended. Register through ChronicleOptions. */
export interface EventTagEnricher {
    /** Gets the additional tags. Throwing rejects the append. */
    getTags(context: EventTagContext): Iterable<NamedTag> | null | undefined;
}
