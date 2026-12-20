// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { field } from '@cratis/fundamentals';
import { vi } from 'vitest';
import { EventSequence, EventSequenceId, type ConcurrencyScopeStrategy, type EventEnrichmentProvider } from '../index.js';
import { eventType, tags } from '../../events/index.js';
import type { ChronicleConnection } from '../../connection/index.js';
import type { IUnitOfWorkManager } from '../../transactions/index.js';

export class PreparedOrder {
    @field(String) value: string;
    constructor(value = 'original') { this.value = value; }
}
eventType('prepared-order')(PreparedOrder);
tags('static')(PreparedOrder);

export function a_prepared_sequence(providers: readonly EventEnrichmentProvider[] = [], verifyContent = vi.fn(), strategy?: ConcurrencyScopeStrategy) {
    const append = vi.fn().mockResolvedValue({ Response: { SequenceNumber: 7n, ConstraintViolations: [], Errors: [] } });
    const connection = { eventSequences: { append, verifyContent } } as unknown as ChronicleConnection;
    const create = () => new EventSequence(EventSequenceId.eventLog, 'store', 'tenant', connection, {} as IUnitOfWorkManager,
        undefined, undefined, undefined, providers, strategy);
    return { sequence: create(), another: create(), append, verifyContent };
}

export function verified(result: number) {
    return vi.fn().mockResolvedValue({ Response: { Result: result } });
}
