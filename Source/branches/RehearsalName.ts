// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { InvalidRehearsalName } from './InvalidRehearsalName.js';

/**
 * Represents the name of a rehearsal: a long-lived stage of production, declared by the application, with its own
 * events and its read models over production's. The absence of a rehearsal is production.
 */
export class RehearsalName {
    /** The pattern a rehearsal name follows: a letter, then at most 31 letters, digits and '-'. */
    static readonly pattern = /^[A-Za-z][A-Za-z0-9-]{0,31}$/;

    /** The names that can never be rehearsals, compared ignoring case. */
    static readonly reservedNames: readonly string[] = ['Production', 'Main'];

    /**
     * Creates a new {@link RehearsalName}. The name is not validated; use {@link RehearsalName.ensureValid} for that.
     * @param value - The name.
     */
    constructor(readonly value: string) {}

    /**
     * Creates a {@link RehearsalName} from a string or returns the given instance.
     * @param value - The name.
     * @returns The {@link RehearsalName}.
     */
    static from(value: string | RehearsalName): RehearsalName {
        return value instanceof RehearsalName ? value : new RehearsalName(value);
    }

    /**
     * Checks whether a value is a valid rehearsal name.
     * @param value - The value to check.
     * @returns True when the value follows the rules for rehearsal names and is not reserved.
     */
    static isValid(value: string | RehearsalName | undefined | null): boolean {
        const name = value instanceof RehearsalName ? value.value : value;
        return typeof name === 'string' &&
            RehearsalName.pattern.test(name) &&
            !RehearsalName.reservedNames.some(reserved => reserved.toLowerCase() === name.toLowerCase());
    }

    /**
     * Ensures a rehearsal name is valid.
     * @param value - The name to check.
     * @returns The valid {@link RehearsalName}.
     * @throws {@link InvalidRehearsalName} when the name is not valid.
     */
    static ensureValid(value: string | RehearsalName): RehearsalName {
        if (!RehearsalName.isValid(value)) {
            throw new InvalidRehearsalName(value instanceof RehearsalName ? value.value : String(value ?? ''));
        }
        return RehearsalName.from(value);
    }

    /**
     * Checks whether this name names the same rehearsal as another; rehearsal names compare ignoring case.
     * @param other - The other name.
     * @returns True when both name the same rehearsal.
     */
    equals(other: string | RehearsalName): boolean {
        return this.value.toLowerCase() === RehearsalName.from(other).value.toLowerCase();
    }

    /** @inheritdoc */
    toString(): string {
        return this.value;
    }
}
