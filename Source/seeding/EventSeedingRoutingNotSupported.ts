// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The exception that is thrown when seed data names an event source type, event stream type or event stream
 * identifier and the connected Chronicle kernel cannot seed with routing. Nothing is seeded in that case.
 */
export class EventSeedingRoutingNotSupported extends Error {
    constructor() {
        super('The Chronicle kernel does not support routing seeded events to an event source type or event stream. Upgrade the kernel, or seed without routing.');
        this.name = 'EventSeedingRoutingNotSupported';
    }
}
