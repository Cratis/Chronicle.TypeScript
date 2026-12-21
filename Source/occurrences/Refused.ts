// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The terminal outcome of an effect that was refused, with the reasons for the refusal. */
export class Refused {
    readonly kind = 'refused' as const;

    /**
     * Creates a new {@link Refused} outcome.
     * @param reasons - Why the effect was refused.
     */
    constructor(readonly reasons: readonly string[]) {}
}
