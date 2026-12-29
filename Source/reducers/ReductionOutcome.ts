// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ObservationState, type PartitionResult, type ReducerMessage } from '@cratis/chronicle.contracts';
import { ArtifactCompletionFailed } from '../artifacts/ArtifactCompletionFailed.js';
import { SEQUENCE_NUMBER_UNAVAILABLE } from '../observation/batches/PartitionSettlement.js';

const stackOf = (error: unknown): string => error instanceof Error ? (error.stack ?? '') : '';

/** Collections that JSON.stringify serializes as `{}`, silently losing their entries. */
const unsupportedCollectionName = (value: unknown): string | undefined =>
    value instanceof Map ? 'Map'
        : value instanceof Set ? 'Set'
            : value instanceof WeakMap ? 'WeakMap'
                : value instanceof WeakSet ? 'WeakSet'
                    : undefined;

const collectionError = (collection: string, path: string): TypeError =>
    new TypeError(`Cannot serialize reducer state${path ? ` property '${path}'` : ''}: ${collection} is not supported because its entries are lost when serialized to JSON; use a plain object or an array.`);

/**
 * Fails fast on the event that produced unsupported state, so the partition fails at that event.
 * Honours `toJSON`, because that is what serialization sees. `path` is the full dotted path.
 */
function assertSerializable(value: unknown, path = '', seen = new WeakSet<object>()): void {
    if (!value || typeof value !== 'object') return;
    const collection = unsupportedCollectionName(value);
    if (collection) throw collectionError(collection, path);
    if (seen.has(value)) return;
    seen.add(value);
    const toJSON = (value as { toJSON?: unknown }).toJSON;
    if (typeof toJSON === 'function') {
        assertSerializable((toJSON as (key: string) => unknown).call(value, path.split('.').at(-1) ?? ''), path, seen);
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, index) => assertSerializable(item, `${path}[${index}]`, seen));
        return;
    }
    for (const [key, entry] of Object.entries(value)) {
        assertSerializable(entry, path ? `${path}.${key}` : key, seen);
    }
}

/** Settlement-time safety net behind `assertSerializable`: guarantees nothing unsupported reaches the wire. */
function rejectUnsupportedReplacer(key: string, value: unknown): unknown {
    const collection = unsupportedCollectionName(value);
    if (collection) throw collectionError(collection, key);
    return value;
}

/**
 * Accumulates the result of reducing one reduce operation: the state, the failure details and the
 * last event that was successfully reduced.
 */
export class ReductionOutcome {
    state = ObservationState.Success;
    lastSuccessfullyObservedEvent = SEQUENCE_NUMBER_UNAVAILABLE;
    readonly exceptionMessages: string[] = [];
    exceptionStackTrace = '';
    retryAfterMilliseconds = 0;
    currentState: unknown;

    /** Gets whether the reduction has failed. */
    get failed(): boolean {
        return this.state === ObservationState.Failed;
    }

    /** Records a failure of the reduction. */
    recordFailure(error: unknown): void {
        this.exceptionMessages.push(String(error));
        this.exceptionStackTrace = stackOf(error);
        this.state = ObservationState.Failed;
    }

    /**
     * Records that a batch method deferred the reduction: nothing is written, and the event source is delivered again later.
     * @param retryAfterMilliseconds - How long to wait before delivering again.
     */
    recordDeferral(retryAfterMilliseconds: number): void {
        this.state = ObservationState.Deferred;
        this.lastSuccessfullyObservedEvent = SEQUENCE_NUMBER_UNAVAILABLE;
        this.retryAfterMilliseconds = retryAfterMilliseconds;
    }

    /**
     * Copies the result of another outcome, such as a failed replay notification shared by every event source of a page.
     * @param other - The outcome to copy.
     */
    copyFrom(other: ReductionOutcome): void {
        this.state = other.state;
        this.lastSuccessfullyObservedEvent = other.lastSuccessfullyObservedEvent;
        this.exceptionMessages.push(...other.exceptionMessages);
        this.exceptionStackTrace = other.exceptionStackTrace;
    }

    /** Records a failure to notify of a replay lifecycle transition. */
    recordReplayNotificationFailure(error: unknown): void {
        if (error instanceof ArtifactCompletionFailed && error.processingError !== undefined) {
            this.exceptionMessages.push(String(error.processingError));
        }
        this.recordFailure(error);
    }

    /** Records a failure to activate the reducer or to complete its activation. */
    recordActivationFailure(error: unknown): void {
        this.exceptionMessages.push(String(error));
        const completionStack = stackOf(error);
        this.exceptionStackTrace = error instanceof ArtifactCompletionFailed && this.exceptionStackTrace
            ? `${this.exceptionStackTrace}\n${completionStack}` : completionStack;
        this.state = ObservationState.Failed;
        if (error instanceof ArtifactCompletionFailed) {
            this.lastSuccessfullyObservedEvent = SEQUENCE_NUMBER_UNAVAILABLE;
        }
    }

    /** Records the next read model state and the event that produced it. */
    recordState(state: unknown, sequenceNumber: bigint): void {
        assertSerializable(state);
        this.currentState = state;
        this.lastSuccessfullyObservedEvent = sequenceNumber;
    }

    /** The read model state as JSON, or an empty string when there is nothing to write. */
    get readModelState(): string {
        return this.state === ObservationState.Success && this.currentState !== undefined
            ? JSON.stringify(this.currentState, rejectUnsupportedReplacer)
            : '';
    }

    /**
     * Creates the result for one event source of a page.
     * @param partition - The partition (event source).
     * @returns The {@link PartitionResult}.
     */
    toPartitionResult(partition: string): PartitionResult {
        return {
            Partition: partition,
            State: this.state,
            LastSuccessfulObservation: this.lastSuccessfullyObservedEvent,
            ExceptionMessages: this.exceptionMessages,
            ExceptionStackTrace: this.exceptionStackTrace,
            RetryAfterMilliseconds: BigInt(Math.max(0, Math.round(this.retryAfterMilliseconds))),
            ReadModelState: this.readModelState
        };
    }

    /**
     * Creates the legacy single-partition result message reported back to a kernel that does not deliver pages.
     * @param partition - The partition (event source).
     * @param deliveryId - The delivery identifier to echo.
     * @returns The {@link ReducerMessage}.
     */
    toMessage(partition: string, deliveryId: bigint = 0n): ReducerMessage {
        return {
            Content: {
                Value0: undefined,
                Value1: {
                    Partition: partition,
                    State: this.state === ObservationState.Deferred ? ObservationState.Failed : this.state,
                    LastSuccessfulObservation: this.lastSuccessfullyObservedEvent,
                    ExceptionMessages: this.exceptionMessages,
                    ExceptionStackTrace: this.exceptionStackTrace,
                    ReadModelState: this.readModelState,
                    DeliveryId: deliveryId,
                    RetryAfterMilliseconds: 0n,
                    Partitions: []
                }
            }
        };
    }
}
