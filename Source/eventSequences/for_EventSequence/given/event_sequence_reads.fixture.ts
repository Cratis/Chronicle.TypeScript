// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { AppendedEventResponse } from '@cratis/chronicle.contracts';
import { vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/index.js';
import { eventType } from '../../../events/index.js';
import type { IUnitOfWorkManager } from '../../../transactions/index.js';
import { EventSequence, EventSequenceId } from '../../index.js';

export class ReadRecorded {}
eventType('ReadRecorded')(ReadRecorded);

export function createSequence() {
    const page = vi.fn();
    const metadataAt = vi.fn();
    const fromSequenceNumber = vi.fn();
    const fromSequenceNumberWithErasedProperties = vi.fn();
    const connection = {
        eventSequences: { page, metadataAt, fromSequenceNumber, fromSequenceNumberWithErasedProperties }
    } as unknown as ChronicleConnection;
    return {
        sequence: new EventSequence(EventSequenceId.eventLog, 'store', 'tenant', connection, {} as IUnitOfWorkManager),
        page, metadataAt, fromSequenceNumber, fromSequenceNumberWithErasedProperties
    };
}

export function wireEvent(sequenceNumber: bigint, erasedProperties: string[] = []): AppendedEventResponse {
    return AppendedEventResponse.fromPartial({
        Content: '{"amount":42}',
        Context: {
            SequenceNumber: sequenceNumber,
            EventType: { Id: 'ReadRecorded', Generation: 1 }
        },
        ErasedProperties: erasedProperties
    });
}
