// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when a constraint names a property its event type does not declare. */
export class PropertyDoesNotExistOnEventType extends Error {
    constructor(readonly eventType: string, readonly property: string) {
        super(`Property '${property}' does not exist on event type '${eventType}'`);
        this.name = 'PropertyDoesNotExistOnEventType';
    }
}
