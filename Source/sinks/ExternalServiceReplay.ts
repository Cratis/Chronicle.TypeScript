// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * Whether a read model stored in an external service can be replayed. It is a policy that can only narrow what the write
 * operations allow: whether an operation is idempotent is declared on the operation.
 *
 * - `allowed` re-sends the state with the same idempotency keys. Refused when registering if a write operation the sink
 *   uses is not idempotent.
 * - `disallowed` makes the observer non-replayable.
 * - `derived` (the default when not stated) allows replay when every write operation the sink uses is idempotent,
 *   otherwise the observer is not replayable.
 */
export type ExternalServiceReplay = 'allowed' | 'disallowed' | 'derived';
