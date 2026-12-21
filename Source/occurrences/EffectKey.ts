// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { createHash } from 'node:crypto';
import type { LeaseToken } from './LeaseToken.js';

/**
 * Identifies one effect within an occurrence, such as reserving stock. The identity stays the same across delivery
 * attempts and lease epochs; the lease only records which claim writes the receipt.
 */
export class EffectKey {
    /**
     * Creates a new {@link EffectKey}.
     * @param occurrence - The occurrence the effect belongs to.
     * @param name - The stable name of the effect within the occurrence, such as `reserve-stock`.
     * @param writtenBy - The lease on the occurrence under which the receipt is written.
     */
    constructor(readonly occurrence: string, readonly name: string, readonly writtenBy: LeaseToken) {}

    /**
     * The stable identity of the effect, the same one the kernel stores. Pass it to external endpoints that honor
     * idempotency keys.
     */
    get value(): string {
        const digest = createHash('sha256').update(encode(this.occurrence) + encode(this.name), 'utf8').digest('hex');
        return `effect:${digest.toUpperCase()}`;
    }

    /**
     * Establishes whether another key identifies the same effect, regardless of the lease that writes it.
     * @param other - The key to compare with.
     * @returns True when both keys name the same occurrence and effect.
     */
    equals(other: EffectKey | undefined): boolean {
        return other !== undefined && other.occurrence === this.occurrence && other.name === this.name;
    }

    /** @inheritdoc */
    toString(): string {
        return this.value;
    }
}

// The length is in UTF-16 code units, as the kernel and the .NET client count it, so every client derives one identity.
function encode(part: string): string {
    return `${part.length}:${part}|`;
}
