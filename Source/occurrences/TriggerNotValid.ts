// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** The exception that is thrown when a trigger, its payload or the kernel's answer about an occurrence is not valid. */
export class TriggerNotValid extends Error {
    /**
     * Creates a new {@link TriggerNotValid}.
     * @param reason - Why the trigger or answer is not valid.
     */
    constructor(reason: string) {
        super(reason);
        this.name = 'TriggerNotValid';
    }
}
