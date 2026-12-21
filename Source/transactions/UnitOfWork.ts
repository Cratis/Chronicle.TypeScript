// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { Guid } from '@cratis/fundamentals';
import type { EffectReceipt as ContractEffectReceipt } from '@cratis/chronicle.contracts';
import { EffectKey } from '../occurrences/EffectKey.js';
import { EffectReceiptNotValid } from '../occurrences/EffectReceiptNotValid.js';
import type { EffectReceiptResult } from '../occurrences/EffectReceiptResult.js';
import { EffectReceiptsNotSupported } from '../occurrences/EffectReceiptsNotSupported.js';
import { NoEvents } from '../occurrences/NoEvents.js';
import { toEffectReceiptContract } from '../occurrences/Occurrences.js';
import { AppendError } from '../eventSequences/AppendError.js';
import { AppendResult } from '../eventSequences/AppendResult.js';
import { ConcurrencyViolation } from '../eventSequences/ConcurrencyViolation.js';
import { ConstraintViolation } from '../eventSequences/ConstraintViolation.js';
import { EventForEventSourceId } from '../eventSequences/EventForEventSourceId.js';
import { EventSequence } from '../eventSequences/EventSequence.js';
import { EventSequenceId } from '../eventSequences/EventSequenceId.js';
import { planDerivedGuards, resolveBatchRouting } from '../eventSequences/resolveEventSourceRouting.js';
import { copyConcurrencyScope, getConcurrencyScopeDefinition } from '../eventSequences/ConcurrencyScopeBuilder.js';
import { validateConcurrencyScopeRoutes } from '../eventSequences/validateConcurrencyScopeRoute.js';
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
import { getPreparedEventTags, withPreparedEventTags } from '../events/preparedEventTags.js';
import { createEventTagResolver, type ResolveEventTags } from '../events/resolveEventTags.js';
import type { UnitOfWorkSettings } from './UnitOfWorkSettings.js';
import type { IDecisionRead } from '../readModels/decisionReads/IDecisionRead.js';
import type { DecisionConflict } from '../readModels/decisionReads/DecisionConflict.js';
import { DecisionReadAfterCompletion } from '../readModels/decisionReads/DecisionReadAfterCompletion.js';
import { DecisionReadConflictsWithConcurrencyScope } from '../readModels/decisionReads/DecisionReadConflictsWithConcurrencyScope.js';
import { DecisionReadSequenceNotSupportedInUnitOfWork } from '../readModels/decisionReads/DecisionReadSequenceNotSupportedInUnitOfWork.js';
import { DecisionReadTargetMismatch } from '../readModels/decisionReads/DecisionReadTargetMismatch.js';
import { getDecisionReadScope, getDecisionReadsTransportGeneration, mergeDecisionReadScopes, type DecisionScope } from '../readModels/decisionReads/decisionReadScopes.js';
import { getDecisionConflicts } from '../readModels/decisionReads/getDecisionConflicts.js';

import { UnitOfWorkEffectReceiptAlreadySet } from './UnitOfWorkEffectReceiptAlreadySet.js';

interface PlannedEffectReceipt {
    readonly key: EffectKey;
    readonly contract: ContractEffectReceipt;
}

interface EventForEventSourceIdWithSequenceNumber {
    readonly sequenceNumber: number;
    readonly eventSequenceId: EventSequenceId;
    readonly eventForEventSourceId: EventForEventSourceId;
}

/**
 * Represents a unit of work that buffers events and commits them as transaction-like append operations.
 */
export class UnitOfWork implements IUnitOfWork {
    private readonly _resolveEventTags: ResolveEventTags;
    private _events: EventForEventSourceIdWithSequenceNumber[] = [];
    private _concurrencyScopes = new Map<string, Map<string, ConcurrencyScope>>();
    private _schedules = new Map<string, Map<string, ScheduledEvent>>();
    private _appendResults: AppendResult[] = [];
    private _decisionReads: IDecisionRead[] = [];
    private _plannedReceipt?: PlannedEffectReceipt;
    private _effectReceipt?: EffectReceiptResult;
    private readonly _decisionScopes = new Map<string, DecisionScope>();
    private _guardedResult?: { isSuccess: boolean; concurrencyViolations: ConcurrencyViolation[] };
    private _commitsInProgress = 0;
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
        this._resolveEventTags = _settings.resolveEventTags ?? createEventTagResolver(_eventStore.name?.value ?? '');
    }

    /** @inheritdoc */
    get isCompleted(): boolean {
        return this._isCommitted || this._isRolledBack;
    }

    /** @inheritdoc */
    get isSuccess(): boolean {
        return this._guardedResult?.isSuccess ?? this._appendResults.every(_ => _.isSuccess);
    }

    /** @inheritdoc */
    get effectReceipt(): EffectReceiptResult | undefined {
        return this._effectReceipt;
    }

    /** @inheritdoc */
    useEffectReceipt(key: EffectKey, response?: unknown): void {
        this.throwIfCompleted();
        if (this._commitsInProgress > 0) throw new EffectReceiptNotValid('The unit of work is already committing.');
        if (this._plannedReceipt && !this._plannedReceipt.key.equals(key)) throw new UnitOfWorkEffectReceiptAlreadySet();
        const contract = toEffectReceiptContract(key, response);
        const snapshot = new EffectKey(contract.OccurrenceId, contract.EffectKey, { occurrenceId: contract.OccurrenceId, epoch: contract.Epoch });
        this._plannedReceipt = { key: snapshot, contract };
    }

    /** @inheritdoc */
    get hasEnrolledDecisionReads(): boolean {
        return this._decisionScopes.size > 0;
    }

    /** @inheritdoc */
    addDecisionRead(read: IDecisionRead): void {
        if (this.isCompleted || this._commitsInProgress > 0) throw new DecisionReadAfterCompletion();
        const scope = getDecisionReadScope(read, this.getGuardedEventLog());
        this.ensureStagedEventsAllowDecisionRead(read.key);
        const existing = this._decisionScopes.get(read.key);
        this._decisionScopes.set(read.key, existing ? mergeDecisionReadScopes(existing, scope) : scope);
        this._decisionReads.push(read);
    }

    /** @inheritdoc */
    getDecisionConflicts(): ReadonlyArray<DecisionConflict> {
        return getDecisionConflicts(this._guardedResult?.concurrencyViolations ?? [], this._decisionReads);
    }

    /** @inheritdoc */
    addEvent(eventSequenceId: EventSequenceId, eventSourceId: string, event: object, options?: TransactionalAppendOptions): void {
        this.throwIfCompleted();
        this.ensureDecisionReadSequence(eventSequenceId);
        const resolved = resolveTransactionalAppendOptions(options);
        const entry = toEventForEventSourceId(eventSourceId, event, resolved);
        const namedTags = this._resolveEventTags(eventSequenceId, eventSourceId, event, entry.namedTags);
        const eventForEventSourceId = namedTags.length > 0 ? { ...entry, namedTags } : entry;
        if (resolved?.concurrencyScope !== undefined) this.addConcurrencyScope(eventSequenceId, eventSourceId, resolved.concurrencyScope);
        this._events.push({
            sequenceNumber: this._events.length,
            eventSequenceId,
            eventForEventSourceId
        });
    }

    /** @inheritdoc */
    addScheduledEvent(eventSequenceId: EventSequenceId, schedule: ScheduledEvent): void {
        this.throwIfCompleted();
        this.ensureDecisionReadSequence(eventSequenceId);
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
        if (this._guardedResult) return this._guardedResult.concurrencyViolations;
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
        this._commitsInProgress++;
        try {
            if (this._plannedReceipt) await this.commitEffectReceipt(this._plannedReceipt);
            else if (this.hasEnrolledDecisionReads) await this.commitDecisionReads();
            else await this.commitEvents();
        } finally {
            this._commitsInProgress--;
        }
    }

    private async commitEffectReceipt(receipt: PlannedEffectReceipt): Promise<void> {
        this._guardedResult = { isSuccess: false, concurrencyViolations: [] };
        try {
            const [id] = this.receiptedSequences();
            if (id === undefined) await this.recordNoEventsReceipt(receipt);
            else await this.appendWithReceipt(id, receipt);
        } finally {
            this._isCommitted = true;
            this._onCompleted(this);
        }
    }

    private receiptedSequences(): Set<string> {
        if (this._schedules.size > 0) {
            throw new EffectReceiptNotValid('The unit of work cannot commit scheduled appends with its events: it also carries an effect receipt, which commits in a different transaction.');
        }
        const sequences = new Set(this._events.map(event => event.eventSequenceId.value));
        for (const id of this._concurrencyScopes.keys()) sequences.add(id);
        if (this.hasEnrolledDecisionReads) sequences.add(EventSequenceId.eventLog.value);
        if (sequences.size > 1) throw new EffectReceiptNotValid('An effect receipt can only be committed with events in a single event sequence.');
        return sequences;
    }

    private async recordNoEventsReceipt({ key, contract }: PlannedEffectReceipt): Promise<void> {
        const occurrences = this._eventStore.occurrences;
        if (!occurrences?.recordEffectReceipt) throw new EffectReceiptsNotSupported();
        const response = contract.Response === '' ? undefined : JSON.parse(contract.Response) as unknown;
        this._effectReceipt = await occurrences.recordEffectReceipt(key, new NoEvents(), response);
        this._guardedResult = { isSuccess: true, concurrencyViolations: [] };
    }

    private async appendWithReceipt(id: string, receipt: PlannedEffectReceipt): Promise<void> {
        const sequence = this.hasEnrolledDecisionReads ? this.getGuardedEventLog() : this._eventStore.getEventSequence(new EventSequenceId(id));
        if (!(sequence instanceof EventSequence)) throw new EffectReceiptsNotSupported();
        const transportGeneration = this.hasEnrolledDecisionReads ? getDecisionReadsTransportGeneration(this._decisionReads, sequence) : undefined;
        const staged = this.prepareEventsForCommit();
        await this.validateBatches(staged.length > 0 ? new Map([[id, staged]]) : new Map());
        const { results, concurrencyViolations, isSuccess, effectReceipt } = await sequence.appendManyWithEffectReceipt(
            staged.map(event => event.eventForEventSourceId), this.getScopes(id), receipt, { correlationId: this.correlationId, transportGeneration });
        this._appendResults = results;
        this._effectReceipt = effectReceipt;
        this._guardedResult = { isSuccess, concurrencyViolations };
    }

    private async commitDecisionReads(): Promise<void> {
        this._guardedResult = { isSuccess: false, concurrencyViolations: [] };
        try {
            const id = EventSequenceId.eventLog.value;
            const sequence = this.getGuardedEventLog();
            // The event log can differ from the one each read was enrolled against, so check every guard against the sequence that receives it.
            const transportGeneration = getDecisionReadsTransportGeneration(this._decisionReads, sequence);
            const staged = this.prepareEventsForCommit();
            this.throwIfSchedulesHaveNoEvents(new Set(staged.map(event => event.eventSequenceId.value)));
            await this.validateBatches(staged.length > 0 ? new Map([[id, staged]]) : new Map());
            const schedules = this.prepareSchedulesForCommit();
            const result = await sequence.appendManyGuarded(staged.map(event => event.eventForEventSourceId), this.getScopes(id),
                { correlationId: this.correlationId }, schedules.get(id), transportGeneration);
            this._appendResults = result.results;
            this._guardedResult = { isSuccess: result.isSuccess, concurrencyViolations: result.concurrencyViolations };
        } finally {
            this._isCommitted = true;
            this._onCompleted(this);
        }
    }

    private async commitEvents(): Promise<void> {
        this.throwIfSchedulesHaveNoEvents(new Set(this._events.map(_ => _.eventSequenceId.value)));

        if (this._events.length > 0) {
            const resultsBySequenceNumber = new Map<number, AppendResult>();
            const eventsByEventSequence = new Map<string, EventForEventSourceIdWithSequenceNumber[]>();

            for (const eventToAppend of this.prepareEventsForCommit()) {
                const key = eventToAppend.eventSequenceId.value;
                const events = eventsByEventSequence.get(key) ?? [];
                events.push(eventToAppend);
                eventsByEventSequence.set(key, events);
            }

            await this.validateBatches(eventsByEventSequence);
            const schedulesBySequence = this.prepareSchedulesForCommit();

            for (const [eventSequenceId, eventsForSequence] of eventsByEventSequence) {
                const sequence = this._eventStore.getEventSequence(new EventSequenceId(eventSequenceId));
                const scopes = this._concurrencyScopes.get(eventSequenceId);
                const options = {
                    correlationId: this.correlationId,
                    ...(scopes && scopes.size > 0 ? { concurrencyScopes: Object.fromEntries(scopes) } : {})
                };
                const events = eventsForSequence.map(_ => _.eventForEventSourceId);
                const schedules = schedulesBySequence.get(eventSequenceId) ?? [];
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
        this._decisionScopes.clear();
        this._decisionReads = [];
        this._plannedReceipt = undefined;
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

    private prepareEventsForCommit(): EventForEventSourceIdWithSequenceNumber[] {
        return this._events.map(entry => {
            const event = entry.eventForEventSourceId;
            const tags = this._resolveEventTags(entry.eventSequenceId, event.eventSourceId, event.event, event.namedTags);
            return { ...entry, eventForEventSourceId: withPreparedEventTags(tags.length ? { ...event, namedTags: tags } : event, tags) };
        });
    }

    private prepareSchedulesForCommit(): Map<string, ScheduledEvent[]> {
        return new Map([...this._schedules].map(([id, schedules]) => {
            const sequence = new EventSequenceId(id);
            return [id, [...schedules.values()].map(schedule => withPreparedEventTags(schedule,
                this._resolveEventTags(sequence, schedule.eventSourceId, schedule.event)))];
        }));
    }

    private async validateBatches(eventsByEventSequence: Map<string, EventForEventSourceIdWithSequenceNumber[]>): Promise<void> {
        // Check every group first: a rejection must not follow a written group.
        await this.throwIfKernelCannotCommitSchedules(eventsByEventSequence);

        const hasNamedTags = [...eventsByEventSequence.values()].some(events =>
            events.some(({ eventForEventSourceId }) => (getPreparedEventTags(eventForEventSourceId)?.length ?? 0) > 0));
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
            validateConcurrencyScopeRoutes(this.getScopes(eventSequenceId), events, routing);
            if (strategy !== ConcurrencyScopeStrategies.optimistic) continue;
            planDerivedGuards(routing, events, undefined, new Set(this.getScopes(eventSequenceId).keys()));
        }
    }

    private throwIfSchedulesHaveNoEvents(sequencesWithEvents: Set<string>): void {
        for (const [eventSequenceId, schedules] of this._schedules) {
            if (schedules.size > 0 && !sequencesWithEvents.has(eventSequenceId)) {
                throw new Error(`The unit of work has scheduled appends for '${eventSequenceId}' but no events to commit them with; schedule on their own with scheduleAppend.`);
            }
        }
    }

    private getGuardedEventLog(): EventSequence {
        const sequence = this._eventStore.eventLog;
        if (!(sequence instanceof EventSequence) || sequence.id.value !== EventSequenceId.eventLog.value) throw new DecisionReadTargetMismatch();
        if (!sequence.matchesTarget(this._eventStore.name.value, this._eventStore.namespace.value)) throw new DecisionReadTargetMismatch();
        return sequence;
    }

    private getScopes(eventSequenceId: string): Map<string, ConcurrencyScope> {
        const scopes = new Map(this._concurrencyScopes.get(eventSequenceId));
        if (eventSequenceId === EventSequenceId.eventLog.value) {
            for (const [key, scope] of this._decisionScopes) scopes.set(key, scope);
        }
        return scopes;
    }

    private addConcurrencyScope(id: EventSequenceId, key: string, scope: ConcurrencyScope): void {
        if (this._decisionScopes.has(key)) throw new DecisionReadConflictsWithConcurrencyScope(key);
        const scopes = this._concurrencyScopes.get(id.value) ?? new Map<string, ConcurrencyScope>();
        const enrolled = scopes.get(key);
        if (enrolled !== undefined && !concurrencyScopesAreEqual(enrolled, scope)) throw new ConflictingConcurrencyScopesInUnitOfWork(id.value);
        const enrolledDefinition = enrolled && getConcurrencyScopeDefinition(enrolled);
        const definition = getConcurrencyScopeDefinition(scope);
        if (enrolledDefinition && definition && enrolledDefinition !== definition) throw new ConflictingConcurrencyScopesInUnitOfWork(id.value);
        // An equal scope without a definition link must not replace one that has it, or route validation would be lost.
        if (enrolledDefinition) return;
        scopes.set(key, copyConcurrencyScope(scope));
        this._concurrencyScopes.set(id.value, scopes);
    }

    private ensureStagedEventsAllowDecisionRead(key: string): void {
        const eventLogId = EventSequenceId.eventLog.value;
        if (this._events.some(event => event.eventSequenceId.value !== eventLogId) || [...this._schedules.keys()].some(id => id !== eventLogId)) {
            throw new DecisionReadSequenceNotSupportedInUnitOfWork();
        }
        if (this._concurrencyScopes.get(eventLogId)?.has(key)) throw new DecisionReadConflictsWithConcurrencyScope(key);
    }

    private ensureDecisionReadSequence(id: EventSequenceId): void {
        if (this.hasEnrolledDecisionReads && id.value !== EventSequenceId.eventLog.value) throw new DecisionReadSequenceNotSupportedInUnitOfWork();
    }

    private throwIfCompleted(): void {
        if (this._isCommitted) {
            throw new Error(`Unit of work ${this.correlationId} is already committed.`);
        }
        if (this._isRolledBack) {
            throw new Error(`Unit of work ${this.correlationId} is already rolled back.`);
        }
        if (this._commitsInProgress === 0) return;
        if (this._plannedReceipt) throw new EffectReceiptNotValid('The unit of work is already committing.');
        if (this.hasEnrolledDecisionReads) {
            throw new Error(`Unit of work ${this.correlationId} is committing its decision reads.`);
        }
    }
}
