// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** A newly issued federation enrollment code. Treat the code as a one-time credential. */
export class FederationEnrollmentCode {
    readonly #code: string;

    /**
     * Creates an enrollment code result.
     * @param id - The enrollment identifier.
     * @param code - The one-time credential. Do not log or persist it.
     * @param expiresAt - When the code expires if not redeemed.
     */
    constructor(readonly id: string, code: string, readonly expiresAt: Date) {
        this.#code = code;
    }

    /** The one-time credential. Do not log or persist it. */
    get code(): string {
        return this.#code;
    }

    /** Returns a representation with the credential hidden. */
    toString(): string {
        return `FederationEnrollmentCode { id: ${this.id}, code: ***, expiresAt: ${this.expiresAt.toISOString()} }`;
    }

    /** Hides the credential when inspected by Node.js, including in console output. */
    [Symbol.for('nodejs.util.inspect.custom')](): string {
        return this.toString();
    }
}
