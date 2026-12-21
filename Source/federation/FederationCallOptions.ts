// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Options for a federation RPC. */
export interface FederationCallOptions {
    /** Cancels the RPC. A canceled write is not automatically submitted again. */
    readonly signal?: AbortSignal;
}
