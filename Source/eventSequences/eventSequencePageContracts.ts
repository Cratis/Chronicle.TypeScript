// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { PageRequest } from '@cratis/chronicle.contracts';
import type { AppendedEvent } from '../events/AppendedEvent.js';
import type { EventSequenceFilter } from './EventSequenceFilter.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import type { EventSequencePage } from './EventSequencePage.js';
import type { EventSequencePageRequest } from './EventSequencePageRequest.js';
import { EventSequenceReadDirection } from './EventSequenceReadDirection.js';

type PageWindow = Pick<PageRequest, 'From' | 'Until' | 'Count' | 'Backward'>;

export function toPageWindow(request: EventSequencePageRequest): { window: PageWindow; onlyZero: boolean; empty: boolean } {
    const { from, until, count, direction } = request;
    ensureValidPageCount(count);
    const backward = direction === EventSequenceReadDirection.backward;
    // Protobuf omits zero bounds. Read at most the first match and keep it only if it is at zero.
    const onlyZero = (backward ? from : until)?.value === 0n;
    // A window that ends at zero but starts past it (forward from > 0, or backward until > 0) holds no events.
    const empty = onlyZero && ((backward ? until : from)?.value ?? 0n) > 0n;
    const window = onlyZero
        ? { From: 0n, Until: 0n, Count: 1, Backward: false }
        : { From: from?.value ?? 0n, Until: until?.value ?? 0n, Count: count, Backward: backward };
    return { window, onlyZero, empty };
}

function ensureValidPageCount(count: number): void {
    const withinBounds = count >= 1 && count <= 1000;
    if (!withinBounds || !Number.isInteger(count)) {
        throw new RangeError('The page count must be between 1 and 1000.');
    }
}

export function toPageFilters(eventTypeIds: string, filter: EventSequenceFilter = {}) {
    const { eventSourceId = '', eventSourceType = '', eventStreamType = '', eventStreamId = '', tags = [] } = filter;
    return {
        EventSourceId: eventSourceId,
        EventSourceType: eventSourceType,
        EventStreamType: eventStreamType,
        EventStreamId: eventStreamId,
        EventTypeIds: eventTypeIds,
        Tags: tags.map(tag => typeof tag === 'string' ? tag : tag.value).join(',')
    };
}

export function toEventSequencePage(events: AppendedEvent[], cursor: bigint, window: PageWindow, onlyZero: boolean): EventSequencePage {
    const backward = window.Backward;
    if (onlyZero) {
        return { events: events.filter(event => event.context.sequenceNumber === 0n), next: undefined, hasMore: false };
    }
    // Zero also encodes an absent cursor. Only a full backward page ending at one may continue
    // at zero, and the caller must verify there is a match there before returning the page.
    const mayContinueAtZero = backward && window.Until === 0n && events.length === window.Count && events.at(-1)?.context.sequenceNumber === 1n;
    const next = cursor !== 0n || mayContinueAtZero ? new EventSequenceNumber(cursor) : undefined;
    return { events, next, hasMore: next !== undefined };
}
