// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid } from '@cratis/fundamentals';
import { AppendError } from '../eventSequences/AppendError.js';
import { AppendResult } from '../eventSequences/AppendResult.js';
import { ConcurrencyViolation } from '../eventSequences/ConcurrencyViolation.js';
import { ConstraintViolation } from '../eventSequences/ConstraintViolation.js';
import { EventForEventSourceId } from '../eventSequences/EventForEventSourceId.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { planDerivedGuards, resolveBatchRouting } from '../eventSequences/resolveEventSourceRouting.js';
import { ensureNamedTagBatchIsSupported } from '../eventSequences/ensureNamedTagBatchIsSupported.js';
import { IEventStore } from '../IEventStore.js';
import type { TransactionalAppendOptions } from './TransactionalAppendOptions.js';
import type { ConcurrencyScope } from '../eventSequences/ConcurrencyScope.js';
import { ConflictingConcurrencyScopesInUnitOfWork } from './ConflictingConcurrencyScopesInUnitOfWork.js';
import { concurrencyScopesAreEqual } from './concurrencyScopesAreEqual.js';
import { toEventForEventSourceId } from './toEventForEventSourceId.js';
import { resolveTransactionalAppendOptions } from './resolveTransactionalAppendOptions.js';
import { IUnitOfWork } from './IUnitOfWork.js';
import { appendWithSchedulesCapability, type ScheduledEvent } from '../eventSequences/ScheduledAppends.js';
import { ScheduledAppendsNotSupported } from '../eventSequences/ScheduledAppendsNotSupported.js';
import { ConcurrencyScopeStrategies } from '../eventSequences/ConcurrencyScopeStrategies.js';
import type { UnitOfWorkSettings } from './UnitOfWorkSettings.js';

interface EventForEventSourceIdWithSequenceNumber {
    readonly sequenceNumber: number;
    readonly eventSequenceId: EventSequenceId;
    readonly eventForEventSourceId: EventForEventSourceId;
}

/**
 * Represents a unit of work that buffers events and commits them as transaction-like append operations.
 */
export class UnitOfWork implements IUnitOfWork {
    private _events: EventForEventSourceIdWithSequenceNumber[] = [];
    private _concurrencyScopes = new Map<string, Map<string, ConcurrencyScope>>();
    private _schedules = new Map<string, Map<string, ScheduledEvent>>();
    private _appendResults: AppendResult[] = [];
    private _isCommitted = false;
    private _isRolledBack = false;
    private _onCompleted: (unitOfWork: IUnitOfWork) => void;

    constructor(
        readonly correlationId: Guid,
        onCompleted: (unitOfWork: IUnitOfWork) => void,
        private readonly _eventStore: IEventStore,
        private readonly _settings: UnitOfWorkSettings = {}
    ) {
        this._onCompleted = onCompleted;
    }

    /** @inheritdoc */
    get isCompleted(): boolean {
        return this._isCommitted || this._isRolledBack;
    }

    /** @inheritdoc */
    get isSuccess(): boolean {
        return this._appendResults.every(_ => _.isSuccess);
    }

    /** @inheritdoc */
    addEvent(eventSequenceId: EventSequenceId, eventSourceId: string, event: object, options?: TransactionalAppendOptions): void {
        this.throwIfCompleted();
        const resolved = resolveTransactionalAppendOptions(options);
        const eventForEventSourceId = toEventForEventSourceId(eventSourceId, event, resolved);
        const scope = resolved?.concurrencyScope;
        const scopesForSequence = this._concurrencyScopes.get(eventSequenceId.value) ?? new Map<string, ConcurrencyScope>();
        if (scope !== undefined) {
            const enrolled = scopesForSequence.get(eventSourceId);
            if (enrolled !== undefined && !concurrencyScopesAreEqual(enrolled, scope)) {
                throw new ConflictingConcurrencyScopesInUnitOfWork(eventSequenceId.value);
            }
            scopesForSequence.set(eventSourceId, { ...scope, ...(scope.eventTypes ? { eventTypes: [...scope.eventTypes] } : {}) });
            this._concurrencyScopes.set(eventSequenceId.value, scopesForSequence);
        }
        this._events.push({
            sequenceNumber: this._events.length,
            eventSequenceId,
            eventForEventSourceId
        });
    }

    /** @inheritdoc */
    addScheduledEvent(eventSequenceId: EventSequenceId, schedule: ScheduledEvent): void {
        this.throwIfCompleted();
        const forSequence = this._schedules.get(eventSequenceId.value) ?? new Map<string, ScheduledEvent>();
        forSequence.set(schedule.key, schedule);
        this._schedules.set(eventSequenceId.value, forSequence);
    }

    /** @inheritdoc */
    getEvents(): ReadonlyArray<object> {
        return this._events.map(_ => _.eventForEventSourceId.event);
    }

    /** @inheritdoc */
    getAppendResults(): ReadonlyArray<AppendResult> {
        return this._appendResults;
    }

    /** @inheritdoc */
    getConstraintViolations(): ReadonlyArray<ConstraintViolation> {
        return this._appendResults.flatMap(appendResult => appendResult.constraintViolations);
    }

    /** @inheritdoc */
    getConcurrencyViolations(): ReadonlyArray<ConcurrencyViolation> {
        return this._appendResults
            .map(appendResult => appendResult.concurrencyViolation)
            .filter((violation): violation is ConcurrencyViolation => violation !== undefined);
    }

    /** @inheritdoc */
    getAppendErrors(): ReadonlyArray<AppendError> {
        return this._appendResults.flatMap(appendResult => appendResult.errors);
    }

    /** @inheritdoc */
    async commit(): Promise<void> {
        this.throwIfCompleted();
        this.throwIfSchedulesHaveNoEvents(new Set(this._events.map(_ => _.eventSequenceId.value)));

        if (this._events.length > 0) {
            const resultsBySequenceNumber = new Map<number, AppendResult>();
            const eventsByEventSequence = new Map<string, EventForEventSourceIdWithSequenceNumber[]>();

            for (const eventToAppend of this._events) {
                const key = eventToAppend.eventSequenceId.value;
                const events = eventsByEventSequence.get(key) ?? [];
                events.push(eventToAppend);
                eventsByEventSequence.set(key, events);
            }

            await this.validateBatches(eventsByEventSequence);

            for (const [eventSequenceId, eventsForSequence] of eventsByEventSequence) {
                const sequence = this._eventStore.getEventSequence(new EventSequenceId(eventSequenceId));
                const scopes = this._concurrencyScopes.get(eventSequenceId);
                const options = {
                    correlationId: this.correlationId,
                    ...(scopes && scopes.size > 0 ? { concurrencyScopes: Object.fromEntries(scopes) } : {})
                };
                const events = eventsForSequence.map(_ => _.eventForEventSourceId);
                const schedules = [...(this._schedules.get(eventSequenceId)?.values() ?? [])];
                // Schedules commit in the events' own transaction, so they travel with the events of their sequence.
                const appendResults = schedules.length > 0
                    ? (await sequence.appendManyWithSchedules(events, schedules, options)).events
                    : await sequence.appendMany(events, options);

                appendResults.forEach((appendResult, index) => {
                    resultsBySequenceNumber.set(eventsForSequence[index].sequenceNumber, appendResult);
                });
            }

            this._appendResults = [...resultsBySequenceNumber.entries()]
                .sort(([left], [right]) => left - right)
                .map(([, appendResult]) => appendResult);
        } else {
            this._appendResults = [];
        }

        this._isCommitted = true;
        this._onCompleted(this);
    }

    /** @inheritdoc */
    async rollback(): Promise<void> {
        this.throwIfCompleted();
        this._isRolledBack = true;
        this._events = [];
        this._schedules = new Map();
        this._concurrencyScopes = new Map();
        this._appendResults = [];
        this._onCompleted(this);
    }

    /** @inheritdoc */
    onCompleted(callback: (unitOfWork: IUnitOfWork) => void): void {
        const previous = this._onCompleted;
        this._onCompleted = unitOfWork => {
            previous(unitOfWork);
            callback(unitOfWork);
        };
    }

    private async validateBatches(eventsByEventSequence: Map<string, EventForEventSourceIdWithSequenceNumber[]>): Promise<void> {
        // Check every group first: a rejection must not follow a written group.
        await this.throwIfKernelCannotCommitSchedules(eventsByEventSequence);

        const hasNamedTags = this._events.some(entry => (entry.eventForEventSourceId.namedTags?.length ?? 0) > 0);
        const hasRegisteredEventSource = this._events.some(entry => entry.eventForEventSourceId.eventSource !== undefined);
        if (hasNamedTags && hasRegisteredEventSource) {
            ensureNamedTagBatchIsSupported(true, true, await this._eventStore.eventLog.getKernelVersion?.());
        }

        this.resolveRoutingForEachSequence(eventsByEventSequence);
    }

    private async throwIfKernelCannotCommitSchedules(eventsByEventSequence: Map<string, EventForEventSourceIdWithSequenceNumber[]>): Promise<void> {
        const hasSchedules = [...this._schedules.values()].some(schedules => schedules.size > 0);
        if (!hasSchedules) return;
        const eventLog = this._eventStore.eventLog;
        const hasKernelCapability = this._settings.hasKernelCapability
            ?? (eventLog?.hasKernelCapability ? (capability: string) => eventLog.hasKernelCapability!(capability) : undefined);
        if (!hasKernelCapability) {
            // A single group is one append whose sequence checks the capability itself; with more groups an earlier
            // group could be written before a later one is refused, so a commit that cannot be checked is refused.
            if (eventsByEventSequence.size > 1) throw new ScheduledAppendsNotSupported();
            return;
        }
        if (!await hasKernelCapability(appendWithSchedulesCapability)) throw new ScheduledAppendsNotSupported();
    }

    private resolveRoutingForEachSequence(eventsByEventSequence: Map<string, EventForEventSourceIdWithSequenceNumber[]>): void {
        // Every strategy resolves routing up front, so an unknown event source refuses the commit before any group is sent.
        // Only the optimistic strategy derives guards; the others leave a batch's scopes to the strategy or the caller.
        const strategy = this._settings.concurrencyScopeStrategy ?? ConcurrencyScopeStrategies.optimistic;
        const eventSources = this._eventStore.eventSources;
        if (!eventSources) return;
        for (const [eventSequenceId, eventsForSequence] of eventsByEventSequence) {
            const events = eventsForSequence.map(_ => _.eventForEventSourceId);
            const routing = events.map(_ => resolveBatchRouting(eventSources, _));
            if (strategy !== ConcurrencyScopeStrategies.optimistic) continue;
            const explicitIds = new Set(this._concurrencyScopes.get(eventSequenceId)?.keys() ?? []);
            planDerivedGuards(routing, events, undefined, explicitIds);
        }
    }

    private throwIfSchedulesHaveNoEvents(sequencesWithEvents: Set<string>): void {
        for (const [eventSequenceId, schedules] of this._schedules) {
            if (schedules.size > 0 && !sequencesWithEvents.has(eventSequenceId)) {
                throw new Error(`The unit of work has scheduled appends for '${eventSequenceId}' but no events to commit them with; schedule on their own with scheduleAppend.`);
            }
        }
    }

    private throwIfCompleted(): void {
        if (this._isCommitted) {
            throw new Error(`Unit of work ${this.correlationId} is already committed.`);
        }
        if (this._isRolledBack) {
            throw new Error(`Unit of work ${this.correlationId} is already rolled back.`);
        }
    }
}
