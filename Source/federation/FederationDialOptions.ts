// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { FederationCallOptions } from './FederationCallOptions.js';

/** Settings for the enrolled kernel's dial link to its authority. */
export interface FederationDialOptions extends FederationCallOptions {
    /** The local namespace. Defaults to `Default`. */
    readonly namespace?: string;
    /** Whether to serve the public outbox over the same connection. Defaults to `true`. */
    readonly serve?: boolean;
    /** The public event types to serve. An empty or omitted list serves all public event types when serving is enabled. */
    readonly serveEventTypes?: readonly string[];
}
