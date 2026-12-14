// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Thrown when the connected kernel does not support scheduled appends. Nothing was scheduled. */
export class ScheduledAppendsNotSupported extends Error {
    /** Creates a new {@link ScheduledAppendsNotSupported}. */
    constructor() {
        super('The Chronicle kernel does not support scheduled appends (it needs 19.244.0 or later). Nothing was scheduled.');
        this.name = 'ScheduledAppendsNotSupported';
    }
}
