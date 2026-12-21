// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The terminal outcome of an effect that was refused, with the reasons for the refusal. */
export class Refused {
    readonly #refused = true;
    readonly kind = 'refused' as const;

    /**
     * Creates a new {@link Refused} outcome.
     * @param reasons - Why the effect was refused.
     */
    constructor(readonly reasons: readonly string[]) {}

    /**
     * Establishes whether a value is a {@link Refused} created by this client, not a look-alike object.
     * @param value - The value to check.
     * @returns True when the value is a {@link Refused}.
     */
    static is(value: unknown): value is Refused {
        return typeof value === 'object' && value !== null && #refused in value;
    }
}
