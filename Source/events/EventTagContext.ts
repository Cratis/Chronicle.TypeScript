// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import type { EventType } from './EventType.js';
import type { NamedTag } from './NamedTag.js';

/** The destination, event, and named tags supplied before any enrichers run. */
export interface EventTagContext {
    readonly eventStoreName: string;
    readonly eventSequenceId: EventSequenceId;
    readonly eventSourceId: string;
    readonly eventType: EventType;
    readonly event: object;
    readonly existingTags: readonly NamedTag[];
}
