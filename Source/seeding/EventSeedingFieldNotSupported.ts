// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The exception that is thrown when an event given to `forEvents` sets a field that seed data cannot carry,
 * such as an occurrence time, subject or named tags. The kernel would otherwise drop the value silently.
 */
export class EventSeedingFieldNotSupported extends Error {
    constructor(readonly field: string) {
        super(`Seed data cannot carry '${field}' of an event. Remove it from the event, or append the event instead of seeding it.`);
        this.name = 'EventSeedingFieldNotSupported';
    }
}
