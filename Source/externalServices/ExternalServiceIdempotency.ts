// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/**
 * What the author of a write operation states about repeating it.
 *
 * This is a statement about the operation, not about the `Idempotency-Key` header. The header is the mechanism Chronicle
 * sends with every write; stating an operation `idempotent` says the service honors it, or that the write is naturally
 * repeatable.
 *
 * - `idempotent` repeating the operation leaves the same result, so a replay can go through it.
 * - `notIdempotent` repeating the operation can change the result again, so a replay cannot go through it.
 */
export type ExternalServiceIdempotency = 'idempotent' | 'notIdempotent';
