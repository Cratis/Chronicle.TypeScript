// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { EffectOutcome as ContractEffectOutcome, EffectReceiptStatus as ContractEffectReceiptStatus, type EffectReceiptRecordResponse } from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { EffectKey } from '../../EffectKey.js';
import { Occurrences, type OccurrencesConnection } from '../../Occurrences.js';

export const key = new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: 3n });
export const recordedAt = '2026-01-02T03:04:05.000Z';

const succeeded = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], ExceptionStackTrace: '', AuthorizationFailureReason: '', CorrelationId: undefined };

/** A receipt as the generated client decodes it. */
export function aReceipt(overrides: Partial<EffectReceiptRecordResponse> = {}): EffectReceiptRecordResponse {
    return {
        Id: key.value,
        OccurrenceId: 'occurrence-1',
        Epoch: 2n,
        Outcome: ContractEffectOutcome.NoEvents,
        EventSequenceId: '',
        FirstSequenceNumber: 0n,
        LastSequenceNumber: 0n,
        Reasons: [],
        Response: '',
        RecordedAt: { Value: recordedAt },
        ...overrides
    };
}

/** A kernel occurrences service that records the calls it receives. */
export class a_kernel_occurrences_service {
    readonly calls: { operation: string; request: unknown }[] = [];
    capabilities = ['effect-receipts'];
    unimplemented = false;
    receipt: EffectReceiptRecordResponse | undefined = aReceipt();
    omitCommandResponse = false;
    status = ContractEffectReceiptStatus.EFFECT_RECEIPT_STATUS_Recorded;
    exceptionMessages: string[] = [];

    readonly connection: OccurrencesConnection = {
        hasKernelCapability: async capability => this.capabilities.includes(capability),
        occurrences: {
            getEffectReceipt: async request => this.answer('get', request, { ...succeeded, ExceptionMessages: this.exceptionMessages, Data: this.receipt }),
            recordEffectReceipt: async request => this.answer('record', request, {
                ...succeeded,
                ExceptionMessages: this.exceptionMessages,
                Response: this.omitCommandResponse ? undefined : { Status: this.status, Receipt: this.receipt }
            })
        }
    };

    readonly occurrences = new Occurrences('store', 'tenant-a', this.connection);

    private answer<T>(operation: string, request: unknown, result: T): T {
        this.calls.push({ operation, request });
        if (this.unimplemented) throw new ClientError(`/Occurrences/${operation}`, Status.UNIMPLEMENTED, '');
        return result;
    }
}
