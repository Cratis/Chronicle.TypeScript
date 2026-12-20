// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The connected kernel cannot register event-owned stream closure constraints. */
export class ClosesStreamConstraintsNotSupported extends Error {
    constructor() {
        super('The connected kernel does not support closing stream constraints. Upgrade the kernel before registering closing declarations.');
        this.name = 'ClosesStreamConstraintsNotSupported';
    }
}
