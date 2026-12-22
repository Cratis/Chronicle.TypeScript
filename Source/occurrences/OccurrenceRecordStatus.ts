// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Describes whether an occurrence was recorded, or why its identity or payload was refused. */
export enum OccurrenceRecordStatus {
    /** The occurrence is durable. */
    recorded = 0,

    /** The same identity and payload were already recorded. */
    alreadyRecorded = 1,

    /** The identity already names another payload. */
    occurrenceIdConflict = 2,

    /** The trigger or payload does not satisfy the registered contract. */
    occurrencePayloadInvalid = 3
}
