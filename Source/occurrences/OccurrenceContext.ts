// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EffectKey } from './EffectKey.js';
import type { LeaseToken } from './LeaseToken.js';
import type { OccurrenceKind } from './OccurrenceKind.js';

/** Describes one attempt to deliver an occurrence. Times come from the kernel. */
export interface OccurrenceContext {
    /** The stable occurrence identity. */
    readonly id: string;
    /** The registered trigger identity. */
    readonly trigger: string;
    /** The source of the occurrence. */
    readonly kind: OccurrenceKind;
    /** The due instant, for a scheduled occurrence. */
    readonly dueAt?: Date;
    /** The durable ingress instant. */
    readonly recordedAt: Date;
    /** The delivery attempt number. */
    readonly attempt: number;
    /** The current fenced lease. */
    readonly lease: LeaseToken;
    /** The event store namespace, when the occurrence is namespace-scoped. */
    readonly namespace?: string;
    /** Signals that the handler should stop work. */
    readonly signal: AbortSignal;

    /**
     * Identifies an effect across redelivery, under the current writing lease.
     * @param name - The stable effect name within the occurrence.
     * @returns The effect key for this occurrence and lease.
     */
    effectKey(name: string): EffectKey;
}

/** @internal Completes the context with effect identities bound to its occurrence and lease. */
export function createOccurrenceContext(attempt: Omit<OccurrenceContext, 'effectKey'>): OccurrenceContext {
    return { ...attempt, effectKey: name => new EffectKey(attempt.id, name, attempt.lease) };
}
