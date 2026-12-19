// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Options for waiting until projections have caught up. */
export interface WaitTillCaughtUpOptions {
    /**
     * Server timeout in milliseconds, defaulting to 5000. `0` checks once and `Infinity` disables both deadlines.
     * Otherwise the client allows 200 extra milliseconds for the server to respond.
     */
    readonly timeoutMs?: number;

    /** Aborts the wait; the call rejects with the abort reason. */
    readonly signal?: AbortSignal;
}
