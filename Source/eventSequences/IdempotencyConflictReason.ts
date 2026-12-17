// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

/** Why the kernel refused to reuse an idempotency key. */
export enum IdempotencyConflictReason {
    content = 'content',
    generation = 'generation',
    unverifiable = 'unverifiable'
}
