// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ScheduleAppendStatus } from '@cratis/chronicle.contracts';
import { derivedType, field } from '@cratis/fundamentals';
import { vi } from 'vitest';
import type { ChronicleConnection } from '../../../connection/index.js';
import { eventType } from '../../../events/eventTypeDecorator.js';
import { a_kernel_import_session } from '../../../imports/for_EventImport/given/a_kernel_import_session.js';
import type { ChronicleLogEntry } from '../../../logging/ChronicleLogEntry.js';
import type { IUnitOfWorkManager } from '../../../transactions/index.js';
import { EventSequence, EventSequenceId } from '../../index.js';

export class Address {
    @field(String) city = 'Example';
}

export class ExtendedAddress extends Address {
    postalCode = '00000';
    contact = 'test-person@example.invalid';
}

@derivedType('registered-address')
export class RegisteredAddress extends Address {
    region = 'Example region';
}

class Delivery {
    @field(Address) destination!: Address;
}

export function an_event_type(id: string) {
    @eventType(id)
    class OrderPlaced {
        @field(Address, { derivatives: [ExtendedAddress] }) address = new Address();
        @field(Address) alternate = new Address();
        @field(Delivery) delivery = new Delivery();
        @field(Array, { genericArguments: [Address] }) stops: Address[] = [];
    }
    return OrderPlaced;
}

export function a_sequence() {
    const append = vi.fn().mockResolvedValue({ Response: { SequenceNumber: 0n, ConstraintViolations: [], Errors: [] } });
    const appendManyForEventSources = vi.fn().mockResolvedValue({ Response: { SequenceNumbers: [0n], ConstraintViolations: [], Errors: [] } });
    const scheduleAppend = vi.fn().mockResolvedValue({ Response: { Status: ScheduleAppendStatus.Scheduled, Revision: 1n } });
    const revise = vi.fn().mockResolvedValue({ IsAuthorized: true });
    const kernelImport = new a_kernel_import_session();
    const log = vi.fn<(entry: ChronicleLogEntry) => void>();
    const connection = {
        eventSequences: { append, appendManyForEventSources, scheduleAppend, revise },
        hasKernelCapability: async () => true,
        imports: kernelImport.client,
        logger: { log }
    } as unknown as ChronicleConnection;
    const sequence = new EventSequence(EventSequenceId.eventLog, 'store', 'tenant', connection, {} as IUnitOfWorkManager);
    return { sequence, append, log };
}
