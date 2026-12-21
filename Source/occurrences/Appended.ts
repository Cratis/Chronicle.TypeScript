// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The outcome of an effect that appended events, with the sequence and the first and last positions it appended at. */
export class Appended {
    readonly #appended = true;
    readonly kind = 'appended' as const;

    /**
     * Creates a new {@link Appended} outcome.
     * @param eventSequenceId - The event sequence the events were appended to.
     * @param first - The sequence number of the first appended event.
     * @param last - The sequence number of the last appended event.
     */
    constructor(readonly eventSequenceId: string, readonly first: bigint, readonly last: bigint) {}

    /**
     * Establishes whether a value is a {@link Appended} created by this client, not a look-alike object.
     * @param value - The value to check.
     * @returns True when the value is a {@link Appended}.
     */
    static is(value: unknown): value is Appended {
        return typeof value === 'object' && value !== null && #appended in value;
    }
}
