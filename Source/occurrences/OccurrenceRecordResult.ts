// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { OccurrenceRecordStatus } from './OccurrenceRecordStatus.js';

/** The durable outcome of recording an occurrence. Retrying the same identity and payload after a lost acknowledgement is safe. */
export interface OccurrenceRecordResult {
    /** The occurrence identity. */
    readonly id: string;

    /** Whether the occurrence was recorded, or why it was refused. */
    readonly status: OccurrenceRecordStatus;
}
