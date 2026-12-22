// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import {
    OccurrenceKind,
    OccurrenceLeaseResult,
    type OccurrenceClaimDetails,
    type QueryResultIEnumerableOccurrenceSnapshotResponse
} from '@cratis/chronicle.contracts';
import { a_kernel_occurrences_service } from '../../for_Occurrences/given/a_kernel_occurrences_service.js';

const succeeded = { IsAuthorized: true, ValidationResults: [], ExceptionMessages: [], ExceptionStackTrace: '', AuthorizationFailureReason: '', CorrelationId: undefined };

/** A claim as the generated client decodes it. */
export function aClaim(overrides: Partial<OccurrenceClaimDetails> = {}): OccurrenceClaimDetails {
    return {
        Id: 'occurrence-1',
        Trigger: 'order-placed',
        Kind: OccurrenceKind.Application,
        Payload: '{"orderId":"o-1"}',
        SchemaRevision: 1n,
        RecordedAt: { Value: '2026-01-02T03:04:05.000Z' },
        Due: undefined,
        Attempts: 1,
        Epoch: 7n,
        LeaseExpiry: undefined,
        ...overrides
    };
}

/** The wake signal stream of a kernel: wakes are coalesced snapshots without data, and the test can fail the stream. */
export class a_wake_stream {
    opened = 0;
    closed = 0;
    private _wakes = 0;
    private _failure?: Error;
    private _resume: () => void = () => {};

    get live(): number {
        return this.opened - this.closed;
    }

    wake(): void {
        this._wakes++;
        this._resume();
    }

    fail(error: Error): void {
        this._failure = error;
        this._resume();
    }

    async *open(signal: AbortSignal | undefined): AsyncIterable<QueryResultIEnumerableOccurrenceSnapshotResponse> {
        this.opened++;
        try {
            while (!signal?.aborted) {
                if (this._failure) {
                    const failure = this._failure;
                    this._failure = undefined;
                    throw failure;
                }
                if (this._wakes > 0) {
                    this._wakes--;
                    yield { ...succeeded, Data: [] };
                    continue;
                }
                await new Promise<void>(resolve => {
                    this._resume = resolve;
                    signal?.addEventListener('abort', () => resolve(), { once: true });
                });
            }
        } finally {
            this.closed++;
        }
    }
}

type Reply = OccurrenceLeaseResult | Error | 'hang';

/** A kernel that hands out claims and answers lease operations, recording every call it receives. */
export class a_delivery_kernel extends a_kernel_occurrences_service {
    readonly claims: OccurrenceClaimDetails[] = [];
    readonly renewals: Reply[] = [];
    completion: OccurrenceLeaseResult = OccurrenceLeaseResult.Updated;
    readonly wakes = new a_wake_stream();

    constructor() {
        super();
        const operations = this.connection.occurrences as unknown as Record<string, unknown>;
        operations.claimOccurrences = async (request: unknown) => {
            this.calls.push({ operation: 'claimOccurrences', request });
            const claim = this.claims.shift();
            return { ...succeeded, Response: { Claims: claim ? [claim] : [] } };
        };
        operations.renewOccurrenceLease = (request: unknown, options?: { signal?: AbortSignal }) => {
            this.calls.push({ operation: 'renewOccurrenceLease', request });
            return this.reply(this.renewals.shift() ?? OccurrenceLeaseResult.Updated, options?.signal);
        };
        operations.completeOccurrence = async (request: unknown) => {
            this.calls.push({ operation: 'completeOccurrence', request });
            return { ...succeeded, Response: { Status: this.completion } };
        };
        operations.failOccurrence = async (request: unknown) => {
            this.calls.push({ operation: 'failOccurrence', request });
            return { ...succeeded, Response: { Status: OccurrenceLeaseResult.Updated } };
        };
        operations.observeOccurrences = (request: unknown, options?: { signal?: AbortSignal }) => {
            this.calls.push({ operation: 'observeOccurrences', request });
            return this.wakes.open(options?.signal);
        };
    }

    operationsNamed(operation: string): { operation: string; request: unknown }[] {
        return this.calls.filter(call => call.operation === operation);
    }

    private async reply(next: Reply, signal: AbortSignal | undefined) {
        if (next === 'hang') {
            return new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
        }
        if (next instanceof Error) throw next;
        return { ...succeeded, Response: { Status: next } };
    }
}
