// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Identifies the event dimensions to complete or inspect. Omit unused dimensions. */
export interface ClosedStreamScope {
    eventSourceId?: string;
    eventSourceType?: string;
    eventStreamType?: string;
    eventStreamId?: string;
}

/** Helpers for common closed-stream scopes. */
export const ClosedStreamScope = {
    /** Creates a scope for a stream type and identifier. */
    forStream(eventStreamType: string, eventStreamId: string): ClosedStreamScope {
        return { eventStreamType, eventStreamId };
    },

    /** Creates a scope covering all streams of one event source. */
    forEventSource(eventSourceId: string): ClosedStreamScope {
        return { eventSourceId };
    }
};
