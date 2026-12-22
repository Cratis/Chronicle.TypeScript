// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The outcome of an effect that succeeded without appending events. */
export class NoEvents {
    readonly #noEvents = true;
    readonly kind = 'noEvents' as const;

    /**
     * Establishes whether a value is a {@link NoEvents} created by this client, not a look-alike object.
     * @param value - The value to check.
     * @returns True when the value is a {@link NoEvents}.
     */
    static is(value: unknown): value is NoEvents {
        return typeof value === 'object' && value !== null && #noEvents in value;
    }
}
