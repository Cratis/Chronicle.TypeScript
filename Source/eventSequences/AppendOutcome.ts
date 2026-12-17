// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The settlement of an idempotent append. */
export enum AppendOutcome {
    appended = 'appended',
    alreadyAppended = 'alreadyAppended',
    alreadyAppendedAfterErasure = 'alreadyAppendedAfterErasure'
}
