// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    EffectOutcome as ContractEffectOutcome,
    EffectReceiptStatus as ContractEffectReceiptStatus,
    OccurrenceIngressStatus,
    OccurrenceKind,
    OccurrenceState,
    type EffectReceiptRecordResponse,
    type OccurrenceSnapshotResponse,
    type OccurrencesClient,
    type RegisterTriggersResponse,
    type QueryResultIEnumerableOccurrenceSnapshotResponse
} from '@cratis/chronicle.contracts';
import { ClientError, Status } from 'nice-grpc-common';
import { EffectKey } from '../../EffectKey.js';
import { Occurrences, type OccurrencesConnection } from '../../Occurrences.js';

export const key = new EffectKey('occurrence-1', 'reserve-stock', { occurrenceId: 'occurrence-1', epoch: 3n });
export const recordedAt = '2026-01-02T03:04:05.000Z';

const succeeded = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], ExceptionStackTrace: '', AuthorizationFailureReason: '', CorrelationId: undefined };

function unexpectedDeliveryCall(): Promise<never> {
    return Promise.reject(new Error('The test did not expect occurrence delivery or lifecycle calls.'));
}

const unusedOccurrenceDeliveryCalls = {
    claimOccurrences: unexpectedDeliveryCall,
    renewOccurrenceLease: unexpectedDeliveryCall,
    completeOccurrence: unexpectedDeliveryCall,
    failOccurrence: unexpectedDeliveryCall,
    recordLifecycleOccurrence: unexpectedDeliveryCall
};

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

/** An occurrence snapshot as the generated client decodes it. */
export function anOccurrence(overrides: Partial<OccurrenceSnapshotResponse> = {}): OccurrenceSnapshotResponse {
    return {
        Id: 'occurrence-1',
        Trigger: 'order-placed',
        Kind: OccurrenceKind.Application,
        Payload: '{"orderId":"o-1"}',
        SchemaRevision: 1n,
        RecordedAt: { Value: recordedAt },
        Due: undefined,
        State: OccurrenceState.Pending,
        Attempts: 0,
        Epoch: 0n,
        Owner: '',
        LeaseExpiry: undefined,
        LastError: '',
        NextAttempt: undefined,
        RetriedBy: '',
        RetriedAt: undefined,
        Receipts: [],
        ...overrides
    };
}

/** Builds a successful observation result. */
export function observed(...snapshots: OccurrenceSnapshotResponse[]): QueryResultIEnumerableOccurrenceSnapshotResponse {
    return { ...succeeded, Data: snapshots };
}

/** A server stream the test pushes results into; it records when the client closes it. */
export class a_kernel_stream {
    readonly results: QueryResultIEnumerableOccurrenceSnapshotResponse[] = [];
    opened = false;
    closed = false;
    private _wake: () => void = () => {};

    push(result: QueryResultIEnumerableOccurrenceSnapshotResponse): void {
        this.results.push(result);
        this._wake();
    }

    async *open(signal: AbortSignal | undefined): AsyncIterable<QueryResultIEnumerableOccurrenceSnapshotResponse> {
        this.opened = true;
        try {
            while (true) {
                if (signal?.aborted) throw new Error('aborted');
                const next = this.results.shift();
                if (next) {
                    yield next;
                    continue;
                }
                await new Promise<void>(resolve => {
                    this._wake = resolve;
                    signal?.addEventListener('abort', () => resolve(), { once: true });
                });
            }
        } finally {
            this.closed = true;
        }
    }
}

/** A kernel occurrences service that records the calls it receives. */
export class a_kernel_occurrences_service {
    readonly calls: { operation: string; request: unknown }[] = [];
    capabilities = ['effect-receipts', 'occurrences'];
    ingressStatus = OccurrenceIngressStatus.OCCURRENCE_INGRESS_STATUS_Recorded;
    ingressId = 'occurrence-1';
    occurrence: OccurrenceSnapshotResponse | undefined = anOccurrence();
    readonly stream = new a_kernel_stream();
    unimplemented = false;
    capabilityCheck: Promise<boolean> | undefined;
    receipt: EffectReceiptRecordResponse | undefined = aReceipt();
    omitCommandResponse = false;
    status = ContractEffectReceiptStatus.EFFECT_RECEIPT_STATUS_Recorded;
    exceptionMessages: string[] = [];
    registration: RegisterTriggersResponse = { Registered: true, Errors: [] };
    retried = true;

    readonly connection = {
        hasKernelCapability: capability => this.capabilityCheck ?? Promise.resolve(this.capabilities.includes(capability)),
        occurrences: {
            getEffectReceipt: async request => this.answer('get', request, { ...succeeded, ExceptionMessages: this.exceptionMessages, Data: this.receipt }),
            recordEffectReceipt: async request => this.answer('record', request, {
                ...succeeded,
                ExceptionMessages: this.exceptionMessages,
                Response: this.omitCommandResponse ? undefined : { Status: this.status, Receipt: this.receipt }
            }),
            recordOccurrence: async request => this.answer('recordOccurrence', request, {
                ...succeeded,
                Response: { Id: this.ingressId, Status: this.ingressStatus }
            }),
            getOccurrence: async request => this.answer('getOccurrence', request, { ...succeeded, Data: this.occurrence }),
            registerTriggers: async request => this.answer('registerTriggers', request, {
                ...succeeded, Response: this.registration
            }),
            retryQuarantinedOccurrence: async request => this.answer('retryQuarantinedOccurrence', request, {
                ...succeeded, ExceptionMessages: this.exceptionMessages, Response: this.retried
            }),
            ...unusedOccurrenceDeliveryCalls,
            observeOccurrences: (request, options) => {
                this.calls.push({ operation: 'observeOccurrences', request });
                return this.stream.open(options?.signal);
            }
        }
    } satisfies Omit<OccurrencesConnection, 'occurrences'> & { occurrences: Pick<OccurrencesClient,
        'getEffectReceipt' | 'recordEffectReceipt' | 'recordOccurrence' | 'getOccurrence' | 'observeOccurrences' |
        'registerTriggers' | 'retryQuarantinedOccurrence'> };

    readonly occurrences = new Occurrences('store', 'tenant-a', this.connection);

    private answer<T>(operation: string, request: unknown, result: T): T {
        this.calls.push({ operation, request });
        if (this.unimplemented) throw new ClientError(`/Occurrences/${operation}`, Status.UNIMPLEMENTED, '');
        return result;
    }
}
