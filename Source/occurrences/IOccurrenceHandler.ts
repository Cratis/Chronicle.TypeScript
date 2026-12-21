// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { OccurrenceContext } from './OccurrenceContext.js';

/** Handles one delivery of a trigger payload. */
export interface IOccurrenceHandler<T> {
    /**
     * Runs an occurrence attempt.
     * @param trigger - The recorded trigger payload.
     * @param context - The delivery attempt and its lease.
     */
    handle(trigger: T, context: OccurrenceContext): Promise<void> | void;
}
