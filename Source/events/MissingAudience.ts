// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The event requires an audience but no named tag supplied one. */
export class MissingAudience extends Error {
    constructor(readonly eventType: Function) {
        super(`Event '${eventType.name}' requires an audience.`);
        this.name = 'MissingAudience';
    }
}
