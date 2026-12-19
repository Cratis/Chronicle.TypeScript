// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { CausationEntry, Tag } from '../events/index.js';
import type { EventSequenceNumber } from './EventSequenceNumber.js';
import type { InitiatorType } from './InitiatorType.js';
import type { ResolvedIdentity } from './ResolvedIdentity.js';

/** The maximum number of requested metadata locators, before deduplication. */
export const maxEventMetadataLocators = 500;

/** Event metadata without payload, generation, revisions, or compliance release. */
export interface EventMetadata {
    readonly sequenceNumber: EventSequenceNumber;
    readonly eventTypeId: string;
    readonly eventSourceType: string;
    readonly eventSourceId: string;
    readonly eventStreamType: string;
    readonly eventStreamId: string;
    readonly occurred: Date;
    readonly correlationId: string;
    readonly causation: CausationEntry[];
    readonly causedBy: ResolvedIdentity;
    readonly initiatorType: InitiatorType;
    readonly tags: Tag[];
    readonly subject: string;
    readonly eventSourceName: string;
}
