// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** What one runtime registration contributes until its outcome is known. */
export interface TemporaryContribution {
    /** An owner no other registration has, so withdrawing it never takes anything from others. */
    readonly owner: string;

    /** The source stores the kernel may have recorded it for. */
    readonly sources: Set<string>;
}
