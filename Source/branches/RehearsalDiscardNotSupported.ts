// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * The error that is thrown when a rehearsal discard cannot be done: a destructive discard, which is not available yet,
 * or a preview against a kernel that does not support it.
 */
export class RehearsalDiscardNotSupported extends Error {
    /**
     * Creates a new {@link RehearsalDiscardNotSupported}.
     * @param rehearsal - The name of the rehearsal.
     * @param destructive - Whether the refused discard was destructive rather than a dry run.
     */
    constructor(readonly rehearsal: string, readonly destructive: boolean) {
        super(destructive
            ? `Discarding the rehearsal '${rehearsal}' is not available yet; pass dryRun true to preview its discard targets.`
            : `The Chronicle kernel cannot preview discarding the rehearsal '${rehearsal}'; it needs Chronicle 19.250.0 or later.`);
        this.name = 'RehearsalDiscardNotSupported';
    }
}
