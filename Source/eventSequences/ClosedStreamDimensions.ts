// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Flags selecting which event dimensions identify the scope of an event-owned closure. */
export enum ClosedStreamDimensions {
    none = 0,
    eventSourceId = 1,
    eventSourceType = 2,
    eventStreamType = 4,
    eventStreamId = 8
}
