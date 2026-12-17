// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Why a decision read cannot be guarded. */
export enum DecisionReadRefusalReason {
    Reducer = 0,
    AmbiguousProjection = 1,
    NotEventLog = 2,
    Join = 3,
    Hierarchy = 4,
    OpenEndedEventTypes = 5,
    Derivatives = 6,
    FromEventProperty = 7,
    NotEventSourceKeyed = 8,
    KeyConversion = 9,
    NoEventTypes = 10,
    UnsupportedEventTypeId = 11,
    InvalidKey = 12,
    FoldIncomplete = 13,
    DefinitionMismatch = 14
}
