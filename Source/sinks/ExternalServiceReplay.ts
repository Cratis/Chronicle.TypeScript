// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Whether a read model stored in an external service can be replayed.
 *
 * - `allowed` re-sends the state with the same idempotency keys.
 * - `disallowed` makes the observer non-replayable.
 */
export type ExternalServiceReplay = 'allowed' | 'disallowed';
