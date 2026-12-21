// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/index.js';
import type { IUnitOfWorkManager } from '../../../transactions/index.js';
import { EventSequence, EventSequenceId } from '../../index.js';

export function createSequence() {
    const completeStreamScope = vi.fn();
    const isStreamScopeCompleted = vi.fn();
    const closedStreams = vi.fn();
    const connection = {
        eventSequences: { completeStream: vi.fn(), completeStreamScope, isStreamScopeCompleted, closedStreams }
    } as unknown as ChronicleConnection;
    return {
        sequence: new EventSequence(EventSequenceId.eventLog, 'store', 'tenant', connection, {} as IUnitOfWorkManager),
        completeStreamScope, isStreamScopeCompleted, closedStreams
    };
}

export const sequenceRoute = { EventStore: 'store', Namespace: 'tenant', EventSequenceId: 'event-log' };
