// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The error that is thrown when a rehearsal name does not follow the rules for rehearsal names.
 */
export class InvalidRehearsalName extends Error {
    /**
     * Creates a new {@link InvalidRehearsalName}.
     * @param rehearsal - The name that was refused.
     */
    constructor(readonly rehearsal: string) {
        super(`'${rehearsal}' is not a valid rehearsal name. It must start with a letter, hold at most 32 letters, digits and '-', and cannot be 'Production' or 'Main'.`);
        this.name = 'InvalidRehearsalName';
    }
}
