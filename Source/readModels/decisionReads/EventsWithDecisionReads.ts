// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { EventForEventSourceId } from '../../eventSequences/EventForEventSourceId.js';
import type { IDecisionRead } from './IDecisionRead.js';

/**
 * Events to append together with the decision reads that guard the append.
 *
 * Return this from a reactor handler when the decision to append was made on read-model state obtained through
 * `decisionReads`. The events are appended in one request guarded by those reads, exactly as
 * `decisionReads.appendMany` does. When a competing append changed what a read decided on, the handling fails and
 * the observer retries the partition, so the reactor reads again and can decide differently.
 */
export class EventsWithDecisionReads {
    /** The events to append, in append order. */
    readonly events: readonly EventForEventSourceId[];

    /** The decision reads that guard the append. */
    readonly guardedBy: readonly IDecisionRead[];

    /**
     * Copies both inputs, so later changes to the given collections do not change what is appended.
     * @param events - The events to append, in append order.
     * @param guardedBy - The decision reads that guard the append.
     * @throws Error when no decision read is given.
     */
    constructor(events: Iterable<EventForEventSourceId>, guardedBy: Iterable<IDecisionRead>) {
        const reads = [...guardedBy];
        if (reads.length === 0) throw new Error('At least one decision read is required.');
        this.events = Object.freeze([...events]);
        this.guardedBy = Object.freeze(reads);
    }
}
