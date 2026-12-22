// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when a constraint refers to an unregistered event type. */
export class TypeIsNotAnEventType extends Error {
    constructor(readonly type: Function) {
        super(`Type '${type.name}' is not an event type. You need to add the @eventType() decorator to it.`);
        this.name = 'TypeIsNotAnEventType';
    }
}
