// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid } from '@cratis/fundamentals';
import { AppendError } from '../eventSequences/AppendError.js';
import { ConcurrencyViolation } from '../eventSequences/ConcurrencyViolation.js';
import { ConstraintViolation } from '../eventSequences/ConstraintViolation.js';
import type { ScheduledEvent } from '../eventSequences/ScheduledAppends.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import type { TransactionalAppendOptions } from './TransactionalAppendOptions.js';
import { AppendResult } from '../eventSequences/AppendResult.js';
import type { DecisionConflict } from '../readModels/decisionReads/DecisionConflict.js';
import type { IDecisionRead } from '../readModels/decisionReads/IDecisionRead.js';
import type { EffectKey } from '../occurrences/EffectKey.js';
import type { EffectReceiptResult } from '../occurrences/EffectReceiptResult.js';

/**
 * Represents a unit of work for buffering event appends and committing them as transactions.
 */
export interface IUnitOfWork {
    /** The correlation identifier used for all appends within this unit of work. */
    readonly correlationId: Guid;

    /** Whether the unit of work has been completed (committed or rolled back). */
    readonly isCompleted: boolean;

    /** Whether all append operations in this unit of work succeeded. */
    readonly isSuccess: boolean;

    /** The durable effect receipt returned by commit, when a receipt was requested and recorded or already existed. */
    readonly effectReceipt?: EffectReceiptResult;

    /**
     * Records the effect receipt atomically with the staged events at commit. Without staged events or guards,
     * records a NoEvents outcome. Calling again with the same key replaces the response.
     * @param key - The effect under the occurrence's current lease.
     * @param response - An optional JSON response to store in the receipt.
     */
    useEffectReceipt?(key: EffectKey, response?: unknown): void;

    /** Whether a protected decision read has been enrolled. */
    readonly hasEnrolledDecisionReads?: boolean;

    /** Enrolls a protected decision read for validation when the unit of work commits. */
    addDecisionRead?(read: IDecisionRead): void;

    /** Gets the distinct read models and keys made stale by a concurrent write. */
    getDecisionConflicts?(): ReadonlyArray<DecisionConflict>;

    /**
     * Adds an event to the unit of work.
     * @param eventSequenceId - The identifier of the event sequence to append to.
     * @param eventSourceId - The event source identifier.
     * @param event - The event payload.
     * @param options - Optional append metadata for this event: registered event source / stream routing, stream and source
     * types, stream identifier, subject, occurrence time, tags, named tags and concurrency scope. Kept with the event until commit.
     * Accepts streamType/streamId/sourceType as aliases of eventStreamType/eventStreamId/eventSourceType.
     * @throws {@link ConflictingAppendOptionNamesInUnitOfWork} when both names have different values; the event is not added.
     * @throws {@link AppendOptionNotSupportedInUnitOfWork} when an unsupported option is given; the event is not added.
     * @throws {@link InvalidNamedTag} when a named tag is invalid; the event is not added.
     */
    addEvent(eventSequenceId: EventSequenceId, eventSourceId: string, event: object, options?: TransactionalAppendOptions): void;

    /**
     * Enrolls an event to append when it is due. It is committed with the events of the unit of work in one transaction, so the
     * events and the schedules exist together or not at all.
     * @param eventSequenceId - The event sequence.
     * @param schedule - The scheduled event. A pending schedule of the same key is replaced; enrolling a key again keeps the last.
     * @throws Error When the unit of work is completed.
     * @remarks Committing throws `ScheduledAppendsNotSupported` against a kernel that does not advertise `append-with-schedules`,
     * and refuses a unit of work that has schedules but no events for their sequence.
     */
    addScheduledEvent(eventSequenceId: EventSequenceId, schedule: ScheduledEvent): void;

    /**
     * Gets all events currently buffered in this unit of work.
     * @returns The buffered events in append order.
     */
    getEvents(): ReadonlyArray<object>;

    /**
     * Gets append results from the latest commit.
     * @returns The append results in append order.
     */
    getAppendResults(): ReadonlyArray<AppendResult>;

    /**
     * Gets any constraint violations that occurred across the append results from the latest commit.
     * @returns A thin filter over {@link getAppendResults}.
     */
    getConstraintViolations(): ReadonlyArray<ConstraintViolation>;

    /**
     * Gets any concurrency violations that occurred across the append results from the latest commit.
     * @returns A thin filter over {@link getAppendResults}.
     */
    getConcurrencyViolations(): ReadonlyArray<ConcurrencyViolation>;

    /**
     * Gets any errors that occurred while attempting to commit.
     * @returns A thin filter over {@link getAppendResults}.
     */
    getAppendErrors(): ReadonlyArray<AppendError>;

    /**
     * Commits all buffered events.
     */
    commit(): Promise<void>;

    /**
     * Rolls back all buffered events.
     */
    rollback(): Promise<void>;

    /**
     * Sets a callback that runs when the unit of work completes.
     * @param callback - Callback to invoke on completion.
     */
    onCompleted(callback: (unitOfWork: IUnitOfWork) => void): void;
}
