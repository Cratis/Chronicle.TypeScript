// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClosedStreamOrigin as WireClosedStreamOrigin, CompleteStreamError as WireCompleteStreamError } from '@cratis/chronicle.contracts';
import type { ClosedStreamResponse, CompleteStreamResponse } from '@cratis/chronicle.contracts';
import type { ClosedStream } from './ClosedStream.js';
import { ClosedStreamOrigin } from './ClosedStreamOrigin.js';
import { CompleteStreamError } from './CompleteStreamError.js';
import type { CompleteStreamResult } from './CompleteStreamResult.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import { UnknownCompleteStreamError } from './UnknownCompleteStreamError.js';

/** Maps a closure record, including legacy rows without an owner or timestamp. */
export function toClosedStream(row: ClosedStreamResponse): ClosedStream {
    return {
        scope: {
            eventSourceId: row.EventSourceId || undefined,
            eventSourceType: row.EventSourceType || undefined,
            eventStreamType: row.EventStreamType || undefined,
            eventStreamId: row.EventStreamId || undefined
        },
        origin: row.Origin === WireClosedStreamOrigin.CompleteStream ? ClosedStreamOrigin.completeStream : ClosedStreamOrigin.closingEvent,
        closedBy: row.ClosedBy || undefined,
        sequenceNumber: new EventSequenceNumber(row.SequenceNumber),
        closedAt: row.ClosedAt ? new Date(row.ClosedAt.Value) : undefined
    };
}

/** Maps scoped completion outcomes without treating unknown errors as already completed. */
export function toScopedCompleteStreamResult(response: CompleteStreamResponse): CompleteStreamResult {
    if (response.IsSuccess) return { isSuccess: true, sequenceNumber: new EventSequenceNumber(response.SequenceNumber) };
    switch (response.Error) {
        case WireCompleteStreamError.AlreadyCompleted: return { isSuccess: false, error: CompleteStreamError.AlreadyCompleted };
        case WireCompleteStreamError.DefaultStreamCannotBeCompleted: return { isSuccess: false, error: CompleteStreamError.DefaultStreamCannotBeCompleted };
        case WireCompleteStreamError.EmptyScope: return { isSuccess: false, error: CompleteStreamError.EmptyScope };
        case WireCompleteStreamError.ExpectedTailMismatch: return { isSuccess: false, error: CompleteStreamError.ExpectedTailMismatch };
        default: throw new UnknownCompleteStreamError(response.Error);
    }
}
