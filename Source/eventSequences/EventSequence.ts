// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { ClientError, Status } from 'nice-grpc-common';
import { ChronicleConnection } from '../connection/index.js';
import { SpanStatusCode, type Span } from '@opentelemetry/api';
import { CompleteStreamError as WireCompleteStreamError } from '@cratis/chronicle.contracts';
import type {
    AppendedEventResponse as ContractsAppendedEvent,
    AppendManyOnceResponse as ContractsAppendManyOnceResponse,
    AppendManyResponse as ContractsAppendManyResponse,
    AppendOnceResponse as ContractsAppendOnceResponse,
    AppendResponse as ContractsAppendResponse,
    EffectReceipt as ContractEffectReceipt,
    PageRequest
} from '@cratis/chronicle.contracts';
import type { EffectKey } from '../occurrences/EffectKey.js';
import type { EffectReceiptResult } from '../occurrences/EffectReceiptResult.js';
import { EffectReceiptStatus } from '../occurrences/EffectReceiptStatus.js';
import { EffectReceiptsNotSupported } from '../occurrences/EffectReceiptsNotSupported.js';
import { effectReceiptsCapability, toClientEffectReceipt } from '../occurrences/Occurrences.js';
import { ContentVerificationResult as ContractsContentVerificationResult } from '@cratis/chronicle.contracts';
import { Constructor, JsonSerializer } from '@cratis/fundamentals';
import { currentCorrelationId, prepareSingleAppend } from './prepareSingleAppend.js';
import { resolveEventSubject } from '../compliance/resolveEventSubject.js';
import { mergeTags } from '../events/mergeTags.js';
import { mergeNamedTags } from '../events/mergeNamedTags.js';
import { getTagsFor } from '../events/tagDecorator.js';
import { prepareBatchAppend } from './prepareBatchAppend.js';
import { createSubclassMemberWarning, type CheckSubclassMembers } from './subclassMemberWarning.js';
import { enrichEventContent } from './enrichEventContent.js';
import { createEnrichmentSnapshot } from './createEnrichmentSnapshot.js';
import type { EventEnrichmentProvider } from './EventEnrichmentProvider.js';
import { ensureNamedTagBatchIsSupported } from './ensureNamedTagBatchIsSupported.js';
import type { PreparedBatchAppend } from './PreparedBatchAppend.js';
import type { PreparedSingleAppend } from './PreparedSingleAppend.js';
import type { WireBatchEvent } from './WireBatchEvent.js';
import { toContractsCausation } from './toContractsCausation.js';
import { createAppendNotification, mapAppendNotificationCausation } from './createAppendNotification.js';
import { getEventTypeFor, getEventTypeMetadata, hasEventType } from '../events/eventTypeDecorator.js';
import type { AppendedEvent } from '../events/AppendedEvent.js';
import type { NamedTag } from '../events/NamedTag.js';
import { toClientEventContext } from '../events/toClientEventContext.js';
import { DecoratorType } from '../types/DecoratorType.js';
import { TypeDiscoverer } from '../types/TypeDiscoverer.js';
import { toClientFailedPartition } from '../observation/toClientFailedPartition.js';
import { AppendedEventWithResult } from './AppendedEventWithResult.js';
import { AppendOperationsBroadcaster } from './AppendOperationsBroadcaster.js';
import { AppendOptions } from './AppendOptions.js';
import { AppendResult } from './AppendResult.js';
import { AppendOutcome } from './AppendOutcome.js';
import type { IdempotentAppendResult } from './IdempotentAppendResult.js';
import type { IdempotencyKeyConflict } from './IdempotencyKeyConflict.js';
import { IdempotentAppendsNotSupported } from './IdempotentAppendsNotSupported.js';
import { RevisionsNotSupported } from './RevisionsNotSupported.js';
import {
    idempotentAppendsCapability, keyForBatchIndex, keyedBatchSequenceNumbers, sendIdempotentAppend, toAppendOutcome,
    toIdempotencyConflict, validateIdempotencyKey, validateIdempotentAppendEvent
} from './idempotentAppendContracts.js';
import type { AppendMetricsContext } from './AppendMetricsContext.js';
import { createPreparedEvent, type PreparedEvent, preparedEventAudience, preparedEventOwner, preparedEventSource, preparedEventType } from './PreparedEvent.js';
import { PreparedEventBelongsToAnotherSequence } from './PreparedEventBelongsToAnotherSequence.js';
import { ContentVerificationResult } from './ContentVerificationResult.js';
import { createAppendResult } from './createAppendResult.js';
import type { ConcurrencyViolation } from './ConcurrencyViolation.js';
import { mapConcurrencyViolation } from './mapConcurrencyViolation.js';
import { DecisionReadTargetMismatch } from '../readModels/decisionReads/DecisionReadTargetMismatch.js';
import { DecisionReadValidateOnlyNotSupported } from '../readModels/decisionReads/DecisionReadValidateOnlyNotSupported.js';
import { CompensateOptions } from './CompensateOptions.js';
import type { ClosedStream } from './ClosedStream.js';
import { ClosedStreamScope } from './ClosedStreamScope.js';
import { ClosedStreamScopesNotSupported } from './ClosedStreamScopesNotSupported.js';
import { toClosedStream, toScopedCompleteStreamResult } from './closedStreamContracts.js';
import { CompleteStreamError } from './CompleteStreamError.js';
import { CompleteStreamResult } from './CompleteStreamResult.js';
import { ConstraintViolation } from './ConstraintViolation.js';
import { EventForEventSourceId } from './EventForEventSourceId.js';
import { IEventSequence } from './IEventSequence.js';
import { ITransactionalEventSequence } from './ITransactionalEventSequence.js';
import { EventSequenceId } from './EventSequenceId.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import type { EventMetadata } from './EventMetadata.js';
import type { EventSequenceFilter } from './EventSequenceFilter.js';
import type { EventSequencePage } from './EventSequencePage.js';
import type { EventSequencePageRequest } from './EventSequencePageRequest.js';
import { EventSequenceReadDirection } from './EventSequenceReadDirection.js';
import { PagedReadsNotSupported } from './PagedReadsNotSupported.js';
import { EventMetadataReadsNotSupported } from './EventMetadataReadsNotSupported.js';
import { ErasedPropertiesReadsNotSupported } from './ErasedPropertiesReadsNotSupported.js';
import { collectEventMetadataLocators } from './collectEventMetadataLocators.js';
import { toClientEventMetadata } from './toClientEventMetadata.js';
import { toEventSequencePage, toPageFilters, toPageWindow } from './eventSequencePageContracts.js';
import { TransactionalEventSequence } from './TransactionalEventSequence.js';
import { WaitForCompletionResult } from './WaitForCompletionResult.js';
import type { WaitForCompletionOptions } from './WaitForCompletionOptions.js';

/** Default timeout for {@link AppendResult.waitForCompletion}, matching the C# client's default. */
const DEFAULT_WAIT_FOR_COMPLETION_TIMEOUT_MS = 5000;
import { observeOperation } from '../telemetry/observeOperation.js';
import { setTelemetryAttribute, setEventSourceId, setSequenceNumber, recordSafeException } from '../telemetry/spanAttributes.js';
import type { ChronicleTelemetryOptions } from '../telemetry/ChronicleTelemetryOptions.js';
import { WellKnownTelemetryNames as names } from '../WellKnownTelemetryNames.js';
import { ChronicleConventionMetrics } from '../Metrics.js';
import { identityProvider, Identity } from '../identity/index.js';
import { causationManager, CausationType } from '../auditing/index.js';
import { fromContractsGuid, toContractsGuid, type Guid } from '../connection/Guid.js';
import { ensureCommandResponse, ensureCommandSuccess, ensureQuerySuccess, type CallResultLike } from '../connection/callResults.js';
import type { ConcurrencyScope } from './ConcurrencyScope.js';
import type { IEventSources } from '../eventSources/IEventSources.js';
import { resolveBatchRouting, resolveScheduleRouting, resolveSingleRouting } from './resolveEventSourceRouting.js';
import { validateConcurrencyScopeRoute, validateConcurrencyScopeRoutes } from './validateConcurrencyScopeRoute.js';
import {
    CancelScheduledAppendStatus,
    ScheduleAppendStatus,
    appendWithSchedulesCapability,
    scheduledAppendsCapability,
    type CancelScheduledAppendResult,
    type ScheduleAppendOptions,
    type ScheduleAppendResult,
    type ScheduledAppend,
    type ScheduledAppendsQuery,
    type AppendManyWithSchedulesResult,
    type ScheduledEvent
} from './ScheduledAppends.js';
import { ScheduledAppendsNotSupported } from './ScheduledAppendsNotSupported.js';
import { toCancelScheduledAppendStatus, toScheduleAppendResult, toScheduleAppendStatus, toScheduledAppend, toStateFilter } from './scheduledAppendContracts.js';
import { ConcurrencyScopeStrategies } from './ConcurrencyScopeStrategies.js';
import type { ConcurrencyScopeStrategy } from './ConcurrencyScopeStrategy.js';
import { resolveConcurrencyScope } from './resolveConcurrencyScope.js';
import { planConcurrencyScopeStrategies } from './planConcurrencyScopeStrategies.js';
import { IUnitOfWorkManager } from '../transactions/IUnitOfWorkManager.js';
import { getPreparedEventTags } from '../events/preparedEventTags.js';
import { audienceTagsOf, createEventTagResolver, resolveDeferredEventTags, type ResolveEventTags } from '../events/resolveEventTags.js';
import { DeferredEvent } from '../events/DeferredEvent.js';
import { beginEventImport } from '../imports/beginEventImport.js';
import { importEvents } from '../imports/importEvents.js';
import type { IEventImport } from '../imports/IEventImport.js';
import type { ImportOptions } from '../imports/ImportOptions.js';
import type { ImportResult } from '../imports/ImportResult.js';
import type { ImportTarget } from '../imports/ImportTarget.js';

type PreparedSourceAppend = PreparedSingleAppend & Pick<EventForEventSourceId, 'eventSourceId'>;
type SingleAppendSource = Parameters<typeof prepareSingleAppend>[0];

/**
 * Implements {@link IEventSequence} by communicating with the Chronicle Kernel
 * via gRPC using the {@link ChronicleConnection}.
 */
export class EventSequence implements IEventSequence {
    readonly transactional: ITransactionalEventSequence;
    readonly appendOperations = new AppendOperationsBroadcaster<AppendedEventWithResult[]>();
    private readonly _checkSubclassMembers: CheckSubclassMembers;

    constructor(
        readonly id: EventSequenceId,
        private readonly _eventStoreName: string,
        private readonly _namespace: string,
        private readonly _connection: ChronicleConnection,
        private readonly _unitOfWorkManager: IUnitOfWorkManager,
        private readonly _resolveConstraintMessage?: (violation: ConstraintViolation) => ConstraintViolation,
        private readonly _telemetry?: ChronicleTelemetryOptions,
        private readonly _eventSources?: IEventSources,
        private readonly _eventEnrichmentProviders: readonly EventEnrichmentProvider[] = [],
        private readonly _concurrencyScopeStrategy: ConcurrencyScopeStrategy = ConcurrencyScopeStrategies.optimistic,
        private readonly _resolveEventTags: ResolveEventTags = createEventTagResolver(_eventStoreName)
    ) {
        this.transactional = new TransactionalEventSequence(this, this._unitOfWorkManager);
        this._checkSubclassMembers = createSubclassMemberWarning(this._connection.logger);
    }

    /** @inheritdoc */
    async append(eventSourceId: string, event: object, options?: AppendOptions): Promise<AppendResult> {
        return this.appendSingle(eventSourceId, { event }, options, async (request, namedTags) => {
            const sequences = this._connection.eventSequences;
            const response = namedTags.length === 0
                ? await sequences.append(request)
                : await sequences.appendWithNamedTags({ ...request, NamedTags: toContractsNamedTags(namedTags) });
            const result = ensureCommandResponse('append event', response);
            return this.mapAppendResponse(result.SequenceNumber, result.ConstraintViolations ?? [], result.Errors ?? [], result.ConcurrencyViolation);
        });
    }

    /** @inheritdoc */
    async appendOnce(eventSourceId: string, event: object, idempotencyKey: string, options?: AppendOptions): Promise<IdempotentAppendResult> {
        const transportGeneration = await this.requireIdempotentAppends(idempotencyKey);
        validateIdempotentAppendEvent(event);
        return this.appendSingle(eventSourceId, { event }, options, async (request, namedTags) => {
            const keyedRequest = { ...request, IdempotencyKey: idempotencyKey };
            const sequences = this.getIdempotentAppendClient(transportGeneration);
            const response = await sendIdempotentAppend(() => namedTags.length === 0
                ? sequences.appendOnce(keyedRequest)
                : sequences.appendOnceWithNamedTags({ ...keyedRequest, NamedTags: toContractsNamedTags(namedTags) }));
            const result = ensureCommandResponse('append event once', response);
            return this.mapIdempotentAppendResult(result, (result.IdempotencyConflicts ?? []).map(toIdempotencyConflict));
        }, result => !result.wasAlreadyAppended);
    }

    /** @inheritdoc */
    async prepare(event: object): Promise<PreparedEvent> {
        if (typeof event?.constructor !== 'function' || !hasEventType(event.constructor)) {
            throw new TypeError('A prepared event requires an event decorated with @eventType.');
        }
        const eventType = getEventTypeFor(event.constructor);
        const correlationId = currentCorrelationId();
        const eventConstructor = event.constructor as Constructor<object>;
        // Captured synchronously, so edits made while enrichment is awaited reach neither the wire nor strategies.
        const captured = JsonSerializer.serialize(event);
        const audience = audienceTagsOf(event);
        const subject = resolveEventSubject(event);
        this._checkSubclassMembers(event, eventConstructor);
        let content = captured;
        if (this._eventEnrichmentProviders.length > 0) {
            // No event source is known yet, so providers see an empty one and a detached copy of the event.
            const snapshot = createEnrichmentSnapshot(event, eventConstructor, captured);
            content = await this.enrichContent({ eventSourceId: '', event: snapshot, content, correlationId });
        }
        return createPreparedEvent(this, eventConstructor, captured, audience, eventType, content, subject,
            getTagsFor(event.constructor as Function).map(tag => tag.value));
    }

    /** @inheritdoc */
    async appendPrepared(eventSourceId: string, prepared: PreparedEvent, options?: AppendOptions): Promise<AppendResult> {
        this.throwIfNotOwner(prepared);
        let instance: object | undefined;
        const source: SingleAppendSource = {
            prepared,
            get event() { return instance ??= preparedEventSource(prepared); }
        };
        return this.appendSingle(eventSourceId, source, options, async (request, namedTags) => {
            const sequences = this._connection.eventSequences;
            const response = namedTags.length === 0
                ? await sequences.append(request)
                : await sequences.appendWithNamedTags({ ...request, NamedTags: toContractsNamedTags(namedTags) });
            const result = ensureCommandResponse('append event', response);
            return this.mapAppendResponse(result.SequenceNumber, result.ConstraintViolations ?? [], result.Errors ?? [], result.ConcurrencyViolation);
        });
    }

    /** @inheritdoc */
    async verifyContent(sequenceNumber: EventSequenceNumber, prepared: PreparedEvent, eventSourceId?: string): Promise<ContentVerificationResult> {
        this.throwIfNotOwner(prepared);
        return observeOperation('verifyContent', async span => {
            this.setSequenceAttributes(span);
            setSequenceNumber(span, sequenceNumber.value);
            try {
                const { eventType } = prepared;
                const response = await this._connection.eventSequences.verifyContent({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    SequenceNumber: sequenceNumber.value,
                    EventType: { Id: eventType.id.value, Generation: eventType.generation.value, Tombstone: eventType.tombstone },
                    Content: prepared.content,
                    EventSourceId: eventSourceId ?? ''
                });
                const result = ensureCommandResponse('verify content', response);
                span.setStatus({ code: SpanStatusCode.OK });
                return toContentVerificationResult(result.Result);
            } catch (error) {
                // A kernel without verification can never prove a duplicate, so it is not an error.
                if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) {
                    span.setStatus({ code: SpanStatusCode.OK });
                    return ContentVerificationResult.unavailable;
                }
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    private throwIfNotOwner(prepared: PreparedEvent): void {
        if (preparedEventOwner(prepared) !== this) throw new PreparedEventBelongsToAnotherSequence();
    }

    private async appendSingle<TResult extends AppendResult>(
        eventSourceId: string,
        source: SingleAppendSource,
        options: AppendOptions | undefined,
        commit: (request: ReturnType<EventSequence['createAppendRequest']>, namedTags: readonly NamedTag[]) => Promise<TResult>,
        shouldPublish: (result: TResult) => boolean = () => true
    ): Promise<TResult> {
        const routing = resolveSingleRouting(this._eventSources, options);
        validateConcurrencyScopeRoute(options?.concurrencyScope, routing);
        const prepared: PreparedSourceAppend = { ...prepareSingleAppend(source, options, this._checkSubclassMembers), eventSourceId };
        // A prepared event was enriched once, when it was prepared.
        if (source.prepared === undefined && this._eventEnrichmentProviders.length > 0) {
            prepared.content = await this.enrichContent({ ...prepared, event: source.event });
        }
        const { eventType, correlationId, tags, causationChain } = prepared;
        // With the built-in resolver a prepared event is rehydrated only if a tag enricher reads it.
        const namedTags = source.prepared
            ? resolveDeferredEventTags(this._resolveEventTags, this.id, eventSourceId, new DeferredEvent(preparedEventType(source.prepared), preparedEventAudience(source.prepared), () => source.event), prepared.namedTags)
            : this._resolveEventTags(this.id, eventSourceId, source.event, prepared.namedTags);

        const sequenceMetricAttributes = this.sequenceMetricAttributes;
        const metricAttributes = { ...sequenceMetricAttributes, [names.attributes.eventTypeId]: eventType.id.value };

        return observeOperation('append', async span => {
            this.setSequenceAttributes(span);
            setEventSourceId(span, eventSourceId, this._telemetry);
            setTelemetryAttribute(span, 'eventTypeId', eventType.id.value);
            setTelemetryAttribute(span, 'eventTypeGeneration', eventType.generation.value);
            if (options?.sourceType) span.setAttribute(names.attributes.eventSourceType, options.sourceType);
            const startTime = performance.now();
            try {
                const request = await this.prepareAppendRequest(prepared, source, routing, options);
                // Fail before the RPC if an existing subscriber needs an instance we cannot rehydrate.
                const notificationEvent = source.prepared && this.appendOperations.hasSubscribers ? source.event : undefined;
                const result = await commit(request, namedTags);
                const durationInSeconds = (performance.now() - startTime) / 1000;
                setSequenceNumber(span, result.sequenceNumber.value);
                span.setStatus({ code: SpanStatusCode.OK });

                this.recordAppendMetrics(result, { eventCount: 1, durationInSeconds, attributes: metricAttributes }, sequenceMetricAttributes);

                if (this.appendOperations.hasSubscribers && shouldPublish(result)) {
                    const event = notificationEvent ?? this.readNotificationEvent(source, span);
                    if (event) this.appendOperations.publish([createAppendNotification(eventSourceId, event, result,
                        correlationId.toString(), mapAppendNotificationCausation(causationChain), tags, undefined, namedTags)]);
                }

                return result;
            } catch (error) {
                recordSafeException(span, error);
                ChronicleConventionMetrics.appendErrors.add(1, sequenceMetricAttributes);
                throw error;
            } finally {
                span.end();
            }
        }, correlationId);
    }

    private readNotificationEvent(source: SingleAppendSource, span: Span): object | undefined {
        try {
            return source.event;
        } catch (error) {
            // A subscriber may have joined during the RPC. A notification failure must not mask the append result.
            recordSafeException(span, error);
            return undefined;
        }
    }

    private get sequenceMetricAttributes(): Record<string, string> {
        return {
            [names.attributes.eventStore]: this._eventStoreName,
            [names.attributes.namespace]: this._namespace,
            [names.attributes.eventSequenceId]: this.id.value
        };
    }

    private async prepareAppendRequest(
        prepared: PreparedSourceAppend,
        source: SingleAppendSource,
        routing: ReturnType<typeof resolveSingleRouting>,
        options?: AppendOptions
    ) {
        const { eventSourceId } = prepared;
        let events: EventForEventSourceId[] | undefined;
        const concurrencyScope = await resolveConcurrencyScope(this._concurrencyScopeStrategy, options?.concurrencyScope, {
            eventSourceId,
            get events() { return events ??= [{ eventSourceId, event: source.event }]; },
            options,
            readTail: this.tailReader
        }, routing ? { routing, streamId: options?.streamId } : undefined);
        return this.createAppendRequest(prepared, concurrencyScope, this.toAppendRouteFields(routing, options));
    }

    private toAppendRouteFields(routing: ReturnType<typeof resolveSingleRouting>, options?: AppendOptions) {
        return {
            EventSourceType: routing?.sourceType ?? options?.sourceType,
            EventStreamType: routing?.streamType ?? options?.streamType,
            EventStreamId: options?.streamId,
            EventSource: routing?.eventSource,
            Occurred: toContractsOccurred(options?.occurred)
        };
    }

    private createAppendRequest(
        { eventSourceId, eventType, correlationId, content, tags, causationChain, identity, subject }: PreparedSourceAppend,
        concurrencyScope: ConcurrencyScope | undefined,
        routeFields: ReturnType<EventSequence['toAppendRouteFields']>
    ) {
        return {
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            CorrelationId: toContractsGuid(correlationId),
            EventSourceId: eventSourceId,
            EventType: {
                Id: eventType.id.value,
                Generation: eventType.generation.value,
                Tombstone: eventType.tombstone
            },
            Content: content,
            Causation: toContractsCausation(causationChain),
            CausedBy: toContractsCausedBy(identity),
            ConcurrencyScope: this.toContractConcurrencyScope(concurrencyScope),
            Tags: tags,
            Subject: subject ?? eventSourceId,
            ...routeFields
        };
    }

    private recordAppendMetrics(
        result: AppendResult,
        { eventCount, durationInSeconds, attributes }: AppendMetricsContext,
        sequenceMetricAttributes: Record<string, string>
    ): void {
        ChronicleConventionMetrics.eventsAppended.add(eventCount, attributes);
        ChronicleConventionMetrics.appendDuration.record(durationInSeconds, attributes);
        if (result.constraintViolations.length > 0) {
            ChronicleConventionMetrics.constraintViolations.add(result.constraintViolations.length, sequenceMetricAttributes);
        }
        if (result.errors.length > 0) {
            ChronicleConventionMetrics.appendErrors.add(result.errors.length, sequenceMetricAttributes);
        }
    }

    /** @inheritdoc */
    getKernelVersion(): Promise<string | undefined> {
        return this._connection.getKernelVersion();
    }

    /** @inheritdoc */
    hasKernelCapability(capability: string): Promise<boolean> {
        return this._connection.hasKernelCapability(capability);
    }

    /** @inheritdoc */
    async appendMany(eventSourceId: string, events: object[], options?: AppendOptions): Promise<AppendResult[]>;
    async appendMany(events: EventForEventSourceId[], options?: AppendOptions): Promise<AppendResult[]>;
    async appendMany(
        eventSourceIdOrEvents: string | EventForEventSourceId[],
        eventsOrOptions?: object[] | AppendOptions,
        options?: AppendOptions
    ): Promise<AppendResult[]> {
        const prepared = prepareBatchAppend(eventSourceIdOrEvents, eventsOrOptions, options, { checkSubclassMembers: this._checkSubclassMembers });
        return (await this.appendPreparedBatch(prepared)).results;
    }

    /** @inheritdoc */
    async appendManyOnce(eventSourceId: string, events: object[], idempotencyKey: string, options?: AppendOptions): Promise<IdempotentAppendResult[]> {
        const transportGeneration = await this.requireIdempotentAppends(idempotencyKey);
        for (const event of events) validateIdempotentAppendEvent(event);
        const prepared = prepareBatchAppend(eventSourceId, events, options, { checkSubclassMembers: this._checkSubclassMembers });
        const { results } = await this.appendBatch(prepared, async wireEvents => {
            const keys = wireEvents.map((_, index) => keyForBatchIndex(idempotencyKey, index));
            const envelope = await this.sendAppendManyOnce(prepared, wireEvents, keys, () => this.getIdempotentAppendClient(transportGeneration));
            const response = ensureCommandResponse('append many events once', envelope);
            return { results: this.toAppendManyOnceResults(response, wireEvents.length) };
        }, result => !result.wasAlreadyAppended);
        return results;
    }

    private async requireIdempotentAppends(key: string): Promise<number> {
        validateIdempotencyKey(key);
        // A capability result cannot certify a transport installed while the check was in flight.
        const transportGeneration = this._connection.transportGeneration;
        let supported: boolean;
        try {
            supported = await this._connection.hasKernelCapability(idempotentAppendsCapability);
        } finally {
            this.requireIdempotentAppendTransport(transportGeneration);
        }
        if (!supported) throw new IdempotentAppendsNotSupported();
        return transportGeneration;
    }

    private getIdempotentAppendClient(transportGeneration: number) {
        // Check after selecting the client, then dispatch on that client without yielding.
        const client = this._connection.eventSequences;
        this.requireIdempotentAppendTransport(transportGeneration);
        return client;
    }

    private requireIdempotentAppendTransport(transportGeneration: number): void {
        if (this._connection.transportGeneration !== transportGeneration) {
            throw new IdempotentAppendsNotSupported('The Chronicle transport changed before the keyed append was sent.');
        }
    }

    /** @internal Checks that the sequence belongs to the supplied store and namespace. */
    matchesTarget(eventStore: string, namespace: string): boolean {
        return this._eventStoreName === eventStore && this._namespace === namespace;
    }

    /** @internal Checks that the sequence talks to the kernel through the supplied connection. */
    usesConnection(connection: ChronicleConnection): boolean {
        return this._connection === connection;
    }

    /**
     * @internal Appends a batch or validates guards alone, preserving all concurrency violations.
     * A transport generation refuses the append unless the client it is sent through still belongs to that generation.
     */
    async appendManyGuarded(events: EventForEventSourceId[], scopes: Map<string, ConcurrencyScope>, options?: AppendOptions, schedules: ScheduledEvent[] = [],
        transportGeneration?: number): Promise<{
        results: AppendResult[];
        concurrencyViolations: ConcurrencyViolation[];
        isSuccess: boolean;
    }> {
        if (schedules.length > 0) await this.validateScheduledAppendBatch(events, schedules);
        const prepared = prepareBatchAppend(events, options, undefined, { allowScopeOnly: scopes.size > 0, checkSubclassMembers: this._checkSubclassMembers });
        for (const [key, scope] of scopes) prepared.concurrencyScopes.set(key, scope);
        const scheduledEvents = schedules.length > 0 ? schedules.map(schedule => this.toScheduledEventContract(schedule, prepared.appendOptions)) : undefined;
        const { results, response } = await this.appendPreparedBatch(prepared, events.length === 0 && scopes.size > 0, scheduledEvents, transportGeneration);
        const concurrencyViolations = (response.ConcurrencyViolations ?? []).map(mapConcurrencyViolation);
        return { results, concurrencyViolations, isSuccess: response.IsSuccess && concurrencyViolations.length === 0 };
    }

    /** @internal Appends a batch and its effect receipt in the same kernel operation. */
    async appendManyWithEffectReceipt(events: EventForEventSourceId[], scopes: Map<string, ConcurrencyScope>,
        receipt: { key: EffectKey; contract: ContractEffectReceipt }, options: AppendOptions & { transportGeneration?: number }): Promise<{
        results: AppendResult[];
        concurrencyViolations: ConcurrencyViolation[];
        isSuccess: boolean;
        effectReceipt?: EffectReceiptResult;
    }> {
        if (!await this._connection.hasKernelCapability(effectReceiptsCapability)) throw new EffectReceiptsNotSupported();
        const prepared = prepareBatchAppend(events, options, undefined, { allowScopeOnly: scopes.size > 0, checkSubclassMembers: this._checkSubclassMembers });
        for (const [source, scope] of scopes) prepared.concurrencyScopes.set(source, scope);
        return this.appendBatch(prepared, async wireEvents => {
            const envelope = await this.sendReceiptedBatch(prepared, wireEvents, receipt.contract, options.transportGeneration).catch(error => {
                if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new EffectReceiptsNotSupported();
                throw error;
            });
            const response = this.resolveAppendManyResponse(envelope, events.length === 0 && scopes.size > 0);
            const concurrencyViolations = (response.ConcurrencyViolations ?? []).map(mapConcurrencyViolation);
            const alreadyRecorded = response.EffectAlreadyRecorded === true;
            const isSuccess = (response.IsSuccess || alreadyRecorded) && concurrencyViolations.length === 0;
            const effectReceipt = isSuccess ? {
                status: alreadyRecorded ? EffectReceiptStatus.alreadyRecorded : EffectReceiptStatus.recorded,
                receipt: toClientEffectReceipt(receipt.key, response.EffectReceipt)
            } : undefined;
            return { results: alreadyRecorded ? [] : this.toAppendManyResults(response, prepared), concurrencyViolations, isSuccess, effectReceipt };
        });
    }

    /**
     * @internal Appends a guarded batch with one idempotency key per event, in one request. The caller checks the
     * kernel capability. A transport generation refuses the append unless the client still belongs to that generation.
     */
    async appendManyGuardedOnce(events: EventForEventSourceId[], idempotencyKeys: readonly string[], scopes: Map<string, ConcurrencyScope>,
        transportGeneration?: number): Promise<{
        results: IdempotentAppendResult[];
        concurrencyViolations: ConcurrencyViolation[];
        isSuccess: boolean;
    }> {
        validateKeyedGuardedAppend(events, idempotencyKeys);
        const prepared = prepareBatchAppend(events, undefined, undefined, { allowScopeOnly: scopes.size > 0, checkSubclassMembers: this._checkSubclassMembers });
        for (const [key, scope] of scopes) prepared.concurrencyScopes.set(key, scope);
        let response: ContractsAppendManyOnceResponse | undefined;
        const { results } = await this.appendBatch(prepared, async wireEvents => {
            const envelope = await this.sendAppendManyOnce(prepared, wireEvents, idempotencyKeys, () => this.getGuardedClient(transportGeneration));
            response = ensureCommandResponse('append many events once', envelope);
            return { results: this.toAppendManyOnceResults(response, wireEvents.length) };
        }, result => !result.wasAlreadyAppended);
        return { results, ...toGuardedOutcome(response) };
    }

    private getGuardedClient(transportGeneration: number | undefined): ChronicleConnection['eventSequences'] {
        const client = this._connection.eventSequences;
        if (transportGeneration !== undefined && this._connection.transportGeneration !== transportGeneration) throw new DecisionReadTargetMismatch();
        return client;
    }

    private async appendPreparedBatch(prepared: PreparedBatchAppend, validateOnly = false, schedules?: ReturnType<EventSequence['toScheduledEventContract']>[],
        transportGeneration?: number) {
        return this.appendBatch(prepared, async wireEvents => {
            const envelope = await this.sendAppendMany(prepared, wireEvents, schedules, transportGeneration);
            const response = this.resolveAppendManyResponse(envelope, validateOnly);
            return { results: this.toAppendManyResults(response, prepared), response };
        });
    }

    private async appendBatch<TResult extends AppendResult, TBatch extends { results: TResult[] }>(
        prepared: PreparedBatchAppend,
        commit: (wireEvents: WireBatchEvent[]) => Promise<TBatch>,
        shouldPublish?: (result: TBatch['results'][number]) => boolean
    ): Promise<TBatch> {
        const { eventsForEventSourceIds, appendOptions, correlationId, concurrencyScopes, eventsToAppend } = prepared;

        const wireEvents: WireBatchEvent[] = eventsToAppend;
        const routings = eventsForEventSourceIds.map(event => resolveBatchRouting(this._eventSources, event, appendOptions));
        validateConcurrencyScopeRoutes(concurrencyScopes, eventsForEventSourceIds, routings);
        if (this._eventEnrichmentProviders.length > 0) {
            for (const [index, { eventSourceId, event }] of eventsForEventSourceIds.entries()) {
                wireEvents[index].Content = await this.enrichContent({ eventSourceId, event, content: wireEvents[index].Content, correlationId });
            }
        }
        this.enrichBatchTags(prepared);
        await this.verifyNamedTagBatch(prepared, routings);
        const scopePlans = planConcurrencyScopeStrategies(this._concurrencyScopeStrategy, prepared, routings);
        const distinctEventSourceIds = [...new Set(eventsForEventSourceIds.map(_ => _.eventSourceId))];

        const batchMetricAttributes = this.sequenceMetricAttributes;

        return observeOperation('appendMany', async span => {
            this.setSequenceAttributes(span);
            if (distinctEventSourceIds.length === 1) {
                setEventSourceId(span, distinctEventSourceIds[0], this._telemetry);
            }
            setTelemetryAttribute(span, 'eventCount', eventsForEventSourceIds.length);
            const startTime = performance.now();
            try {
                this.applyBatchRouting(wireEvents, routings);
                for (const { eventSourceId, events, guard } of scopePlans) {
                    concurrencyScopes.set(eventSourceId, await resolveConcurrencyScope(this._concurrencyScopeStrategy,
                        concurrencyScopes.get(eventSourceId), { eventSourceId, events, options: appendOptions, readTail: this.tailReader }, guard));
                }
                const result = await commit(wireEvents);
                const durationInSeconds = (performance.now() - startTime) / 1000;
                span.setStatus({ code: SpanStatusCode.OK });

                this.recordAppendManyMetrics(result.results, { eventCount: eventsForEventSourceIds.length, durationInSeconds, attributes: batchMetricAttributes });
                this.publishAppendMany(prepared, result.results, shouldPublish);

                return result;
            } catch (error) {
                recordSafeException(span, error);
                ChronicleConventionMetrics.appendErrors.add(1, batchMetricAttributes);
                throw error;
            } finally {
                span.end();
            }
        }, correlationId);
    }

    private resolveAppendManyResponse(response: Awaited<ReturnType<EventSequence['sendAppendMany']>>, validateOnly: boolean): ContractsAppendManyResponse {
        if (validateOnly && response.ValidationResults?.some(({ Message }) => Message === 'At least one event is required.')) {
            throw new DecisionReadValidateOnlyNotSupported();
        }
        return ensureCommandResponse('append many events', response);
    }

    private enrichBatchTags(prepared: PreparedBatchAppend): void {
        for (const [index, entry] of prepared.eventsForEventSourceIds.entries()) {
            prepared.namedTags[index] = getPreparedEventTags(entry) ?? this._resolveEventTags(this.id, entry.eventSourceId, entry.event, prepared.namedTags[index]);
        }
    }

    private async verifyNamedTagBatch(prepared: PreparedBatchAppend, routings: ReturnType<typeof resolveBatchRouting>[]): Promise<void> {
        if (prepared.namedTags.some(tags => tags.length > 0) && routings.some(routing => routing?.eventSource !== undefined)) {
            ensureNamedTagBatchIsSupported(true, true, await this.getKernelVersion());
        }
    }

    private applyBatchRouting(wireEvents: WireBatchEvent[], routings: ReturnType<typeof resolveBatchRouting>[]): void {
        routings.forEach((routing, index) => {
            if (!routing) return;
            wireEvents[index] = {
                ...wireEvents[index],
                EventSourceType: routing.sourceType,
                EventStreamType: routing.streamType ?? wireEvents[index].EventStreamType,
                EventSource: routing.eventSource
            };
        });
    }

    private enrichContent(
        { eventSourceId, event, content, correlationId }: Pick<PreparedSourceAppend, 'eventSourceId' | 'content' | 'correlationId'> & Pick<EventForEventSourceId, 'event'>
    ): Promise<string> {
        return enrichEventContent(content, {
            event, eventType: getEventTypeFor(event.constructor as Function),
            eventStore: this._eventStoreName, namespace: this._namespace,
            eventSequenceId: this.id, eventSourceId, correlationId
        }, this._eventEnrichmentProviders);
    }

    private async sendAppendMany(
        prepared: PreparedBatchAppend,
        wireEvents: WireBatchEvent[],
        schedules?: ReturnType<EventSequence['toScheduledEventContract']>[],
        transportGeneration?: number
    ) {
        const request = { ...this.createBatchRequest(prepared), Events: wireEvents, ...(schedules ? { Schedules: schedules } : {}) };
        // Checked in the same tick as the client is selected: a reconnect after this point cannot move the call to another channel.
        if (transportGeneration !== undefined && this._connection.transportGeneration !== transportGeneration) throw new DecisionReadTargetMismatch();
        const eventSequences = this._connection.eventSequences;
        return prepared.namedTags.every(tagsForEvent => tagsForEvent.length === 0)
            ? await eventSequences.appendManyForEventSources(request)
            : await eventSequences.appendManyForEventSourcesWithNamedTags({
                ...request,
                Events: wireEvents.map((wireEvent, index) => ({ ...wireEvent, NamedTags: toContractsNamedTags(prepared.namedTags[index]) }))
            });
    }

    private async sendAppendManyOnce(prepared: PreparedBatchAppend, wireEvents: WireBatchEvent[], keys: readonly string[],
        selectClient: () => ChronicleConnection['eventSequences']) {
        const request = { ...this.createBatchRequest(prepared), Tags: [] };
        const eventSequences = selectClient();
        return sendIdempotentAppend(() => prepared.namedTags.every(tagsForEvent => tagsForEvent.length === 0)
            ? eventSequences.appendManyOnce({ ...request, Events: wireEvents.map((Event, index) => ({ Event, IdempotencyKey: keys[index] })) })
            : eventSequences.appendManyOnceWithNamedTags({
                ...request,
                Events: wireEvents.map((event, index) => ({
                    Event: { ...event, NamedTags: toContractsNamedTags(prepared.namedTags[index]) }, IdempotencyKey: keys[index]
                }))
            }));
    }

    private async sendReceiptedBatch(prepared: PreparedBatchAppend, wireEvents: WireBatchEvent[], receipt: ContractEffectReceipt,
        transportGeneration?: number) {
        if (transportGeneration !== undefined && this._connection.transportGeneration !== transportGeneration) throw new DecisionReadTargetMismatch();
        const client = this._connection.receiptedEventSequences;
        const request = this.createBatchRequest(prepared, receipt);
        if (prepared.namedTags.every(tags => tags.length === 0)) {
            if (!client?.appendManyForEventSources) throw new EffectReceiptsNotSupported();
            return client.appendManyForEventSources({ ...request, Events: wireEvents });
        }
        if (!client?.appendManyForEventSourcesWithNamedTags) throw new EffectReceiptsNotSupported();
        return client.appendManyForEventSourcesWithNamedTags({
            ...request,
            Events: wireEvents.map((wireEvent, index) => ({ ...wireEvent, NamedTags: toContractsNamedTags(prepared.namedTags[index]) }))
        });
    }

    private createBatchRequest({ correlationId, batchCausationChain, identity, concurrencyScopes }: PreparedBatchAppend, receipt?: ContractEffectReceipt) {
        return {
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            CorrelationId: toContractsGuid(correlationId),
            Causation: toContractsCausation(batchCausationChain),
            CausedBy: toContractsCausedBy(identity),
            ...(receipt === undefined ? {} : { EffectReceipt: receipt }),
            ConcurrencyScopes: [...concurrencyScopes].map(([eventSourceId, scope]) => ({
                EventSourceId: eventSourceId,
                Scope: this.toContractConcurrencyScope(scope)
            }))
        };
    }

    private toAppendManyResults(appendManyResponse: ContractsAppendManyResponse, { eventsForEventSourceIds }: PreparedBatchAppend): AppendResult[] {
        const eventCount = eventsForEventSourceIds.length;
        // Mirrors the C# client: every per-event AppendResult in a batch carries all
        // constraint violations and the first concurrency violation of the whole batch —
        // the wire response doesn't correlate either back to a specific event index.
        const firstConcurrencyViolation: ContractsAppendManyResponse['ConcurrencyViolations'][number] | undefined =
            (appendManyResponse.ConcurrencyViolations ?? [])[0];
        const sequenceNumbers: ContractsAppendManyResponse['SequenceNumbers'] = appendManyResponse.SequenceNumbers ?? [];
        const constraintViolations: ContractsAppendManyResponse['ConstraintViolations'] = appendManyResponse.ConstraintViolations ?? [];
        const errors: ContractsAppendManyResponse['Errors'] = appendManyResponse.Errors ?? [];
        if (sequenceNumbers.length === 0) {
            const hasRejectionDetails = constraintViolations.length > 0 || errors.length > 0 || firstConcurrencyViolation !== undefined;
            if (hasRejectionDetails) {
                return Array.from({ length: eventCount }, () => this.mapAppendResponse(0n, constraintViolations, errors, firstConcurrencyViolation));
            }
            if (eventCount > 0) {
                throw new Error('Append many events returned no sequence numbers or rejection details.');
            }
        }
        return sequenceNumbers.map((sequenceNumber, index) =>
            this.mapAppendResponse(
                sequenceNumber,
                constraintViolations,
                errors.filter((_, errorIndex) => errorIndex === index),
                firstConcurrencyViolation
            )
        );
    }

    private recordAppendManyMetrics(
        result: AppendResult[],
        { eventCount, durationInSeconds, attributes }: AppendMetricsContext
    ): void {
        ChronicleConventionMetrics.batchAppendsPerformed.add(1, attributes);
        ChronicleConventionMetrics.eventsAppended.add(eventCount, attributes);
        ChronicleConventionMetrics.appendManyDuration.record(durationInSeconds, attributes);

        const totalViolations = result.reduce((sum: number, appendResult: AppendResult) => sum + appendResult.constraintViolations.length, 0);
        if (totalViolations > 0) {
            ChronicleConventionMetrics.constraintViolations.add(totalViolations, attributes);
        }
        const totalErrors = result.reduce((sum: number, appendResult: AppendResult) => sum + appendResult.errors.length, 0);
        if (totalErrors > 0) {
            ChronicleConventionMetrics.appendErrors.add(totalErrors, attributes);
        }
    }

    private publishAppendMany<TResult extends AppendResult>(
        { eventsForEventSourceIds, correlationId, batchCausationChain, eventsToAppend, namedTags }: PreparedBatchAppend,
        result: TResult[],
        shouldPublish: (result: TResult) => boolean = () => true
    ): void {
        if (!this.appendOperations.hasSubscribers || result.length === 0) return;

        const occurredAt = new Date();
        const causationEntries = mapAppendNotificationCausation(batchCausationChain);
        const notifications = result.flatMap((appendResult, index) => {
            if (!shouldPublish(appendResult)) return [];
            const { eventSourceId, event } = eventsForEventSourceIds[index];
            return [createAppendNotification(eventSourceId, event, appendResult, correlationId.toString(),
                causationEntries, eventsToAppend[index].Tags, occurredAt, namedTags[index])];
        });
        if (notifications.length > 0) this.appendOperations.publish(notifications);
    }

    /** @inheritdoc */
    import(events: AsyncIterable<EventForEventSourceId> | Iterable<EventForEventSourceId>, options?: ImportOptions): Promise<ImportResult> {
        return importEvents(this.importTarget, events, options);
    }

    /** @inheritdoc */
    beginImport(options?: ImportOptions): Promise<IEventImport>;
    beginImport(importId: string | Guid, options?: ImportOptions): Promise<IEventImport>;
    beginImport(importIdOrOptions?: string | Guid | ImportOptions, options?: ImportOptions): Promise<IEventImport> {
        return beginEventImport(this.importTarget, importIdOrOptions, options);
    }

    private get importTarget(): ImportTarget {
        return {
            imports: this._connection.imports,
            eventStore: this._eventStoreName,
            namespace: this._namespace,
            eventSequenceId: this.id.value,
            eventSources: this._eventSources,
            resolveEventTags: (entry, tags) => this._resolveEventTags(this.id, entry.eventSourceId, entry.event, tags),
            checkSubclassMembers: this._checkSubclassMembers
        };
    }

    /** @inheritdoc */
    async getNextSequenceNumber(): Promise<EventSequenceNumber> {
        const tail = await this.getTailSequenceNumber();
        if (tail.value === EventSequenceNumber.unset.value) {
            return EventSequenceNumber.first;
        }
        return new EventSequenceNumber(tail.value + 1n);
    }

    /** @inheritdoc */
    async getTailSequenceNumber(
        eventSourceId?: string,
        eventSourceType?: string,
        eventStreamType?: string,
        eventStreamId?: string,
        filterEventTypes?: Constructor[]
    ): Promise<EventSequenceNumber> {
        return observeOperation('getTailSequenceNumber', async span => {
            this.setSequenceAttributes(span);
            setEventSourceId(span, eventSourceId, this._telemetry);
            try {
                const response = await this._connection.eventSequences.tailSequenceNumber({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    EventSourceId: eventSourceId ?? '',
                    EventTypeIds: this.joinEventTypeIds(filterEventTypes ?? []),
                    // An unspecified route dimension must not narrow the read: appends without explicit
                    // routes are resolved by the kernel, so a 'Default' stream type would report the tail
                    // of the legacy stream instead of the sequence the next append continues.
                    EventSourceType: eventSourceType ?? '',
                    EventStreamId: eventStreamId ?? '',
                    EventStreamType: eventStreamType ?? ''
                });

                const data = ensureQuerySuccess('get tail sequence number', response);
                const result = new EventSequenceNumber(data?.SequenceNumber ?? 0n);
                setSequenceNumber(span, result.value);
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    /** @inheritdoc */
    async getTailSequenceNumberForObserver(observerType: Constructor): Promise<EventSequenceNumber> {
        const eventTypes = this.getEventTypesHandledBy(observerType);
        return this.getTailSequenceNumber(undefined, undefined, undefined, undefined, eventTypes);
    }

    /** @inheritdoc */
    async hasEventsFor(eventSourceId: string): Promise<boolean> {
        return observeOperation('hasEventsFor', async span => {
            this.setSequenceAttributes(span);
            setEventSourceId(span, eventSourceId, this._telemetry);
            try {
                const response = await this._connection.eventSequences.hasEventsForEventSourceId({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    EventSourceId: eventSourceId
                });

                const result = ensureQuerySuccess('has events for event source', response)?.HasEvents ?? false;
                setTelemetryAttribute(span, 'hasEvents', result);
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    /** @inheritdoc */
    async getForEventSourceIdAndEventTypes(
        eventSourceId: string,
        eventTypes: Constructor[],
        eventStreamType?: string,
        eventStreamId?: string,
        eventSourceType?: string
    ): Promise<AppendedEvent[]> {
        return observeOperation('getForEventSourceIdAndEventTypes', async span => {
            this.setSequenceAttributes(span);
            setEventSourceId(span, eventSourceId, this._telemetry);
            try {
                const response = await this._connection.eventSequences.forEventSourceIdAndEventTypes({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    EventSourceId: eventSourceId,
                    // An unspecified dimension must not narrow the read; a 'Default' stream type would
                    // hide every event the kernel routed for an append that carried no explicit route.
                    EventStreamType: eventStreamType ?? '',
                    EventStreamId: eventStreamId ?? '',
                    EventSourceType: eventSourceType ?? '',
                    EventTypeIds: this.joinEventTypeIds(eventTypes)
                });

                const result = ensureQuerySuccess('get events for event source id and event types', response).map(event => this.toClientAppendedEvent(event));
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    /** @inheritdoc */
    async getPage(request: EventSequencePageRequest, options?: { signal?: AbortSignal }): Promise<EventSequencePage> {
        return this.observeSequenceOperation('getPage', PagedReadsNotSupported, async span => {
            const { window, onlyZero, empty } = toPageWindow(request);
            const { filter } = request;
            options?.signal?.throwIfAborted();
            setEventSourceId(span, filter?.eventSourceId, this._telemetry);
            if (request.from) setSequenceNumber(span, request.from.value);
            const eventTypeIds = this.joinEventTypeIds(filter?.eventTypes ?? []);
            const pageRequest = {
                EventStore: this._eventStoreName,
                Namespace: this._namespace,
                EventSequenceId: this.id.value,
                ...window,
                ...toPageFilters(eventTypeIds, filter)
            };
            const response = await this._connection.eventSequences.page(pageRequest, options);
            const data = ensureQuerySuccess('get event sequence page', response)!;
            const events = data.Events.map(event => this.toClientAppendedEvent(event));
            if (empty) return { events: [], next: undefined, hasMore: false };
            const page = toEventSequencePage(events, data.Next, window, onlyZero);
            return this.verifyZeroContinuation(page, pageRequest, options);
        });
    }

    /** @inheritdoc */
    getLatest(count: number, filter?: EventSequenceFilter, options?: { signal?: AbortSignal }): Promise<EventSequencePage> {
        return this.getPage({ count, direction: EventSequenceReadDirection.backward, filter }, options);
    }

    /** @inheritdoc */
    getMetadataAt(sequenceNumber: EventSequenceNumber): Promise<EventMetadata | undefined>;
    /** @inheritdoc */
    getMetadataAt(sequenceNumbers: Iterable<EventSequenceNumber>): Promise<Map<bigint, EventMetadata>>;
    async getMetadataAt(sequenceNumbers: EventSequenceNumber | Iterable<EventSequenceNumber>): Promise<EventMetadata | Map<bigint, EventMetadata> | undefined> {
        return this.observeSequenceOperation('getMetadataAt', EventMetadataReadsNotSupported, async span => {
            if (sequenceNumbers instanceof EventSequenceNumber) {
                setSequenceNumber(span, sequenceNumbers.value);
                const metadata = await this.readMetadataAt([sequenceNumbers.value]);
                return metadata.get(sequenceNumbers.value);
            }
            const locators = collectEventMetadataLocators(sequenceNumbers);
            return locators.length ? await this.readMetadataAt(locators) : new Map<bigint, EventMetadata>();
        });
    }

    private async readMetadataAt(locators: bigint[]): Promise<Map<bigint, EventMetadata>> {
        const response = await this._connection.eventSequences.metadataAt({
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            SequenceNumbers: locators
        });
        const entries = ensureQuerySuccess('get event metadata at sequence numbers', response);
        return new Map(entries.map(entry => [entry.SequenceNumber, toClientEventMetadata(entry)]));
    }

    /** @inheritdoc */
    async getFromSequenceNumberWithErasedProperties(
        sequenceNumber: EventSequenceNumber,
        eventSourceId?: string,
        filterEventTypes?: Constructor[]
    ): Promise<AppendedEvent[]> {
        return this.observeSequenceOperation('getFromSequenceNumberWithErasedProperties', ErasedPropertiesReadsNotSupported, async span => {
            setSequenceNumber(span, sequenceNumber.value);
            setEventSourceId(span, eventSourceId, this._telemetry);
            const response = await this._connection.eventSequences.fromSequenceNumberWithErasedProperties({
                EventStore: this._eventStoreName,
                Namespace: this._namespace,
                EventSequenceId: this.id.value,
                FromEventSequenceNumber: sequenceNumber.value,
                EventSourceId: eventSourceId ?? '',
                EventTypeIds: this.joinEventTypeIds(filterEventTypes ?? [])
            });
            return ensureQuerySuccess('get events with erased properties from sequence number', response)
                .map(event => this.toClientAppendedEvent(event));
        });
    }

    /** @inheritdoc */
    async getFromSequenceNumber(
        sequenceNumber: EventSequenceNumber,
        eventSourceId?: string,
        filterEventTypes?: Constructor[]
    ): Promise<AppendedEvent[]> {
        return observeOperation('getFromSequenceNumber', async span => {
            this.setSequenceAttributes(span);
            setSequenceNumber(span, sequenceNumber.value);
            setEventSourceId(span, eventSourceId, this._telemetry);
            try {
                const response = await this._connection.eventSequences.fromSequenceNumber({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    FromEventSequenceNumber: sequenceNumber.value,
                    EventSourceId: eventSourceId ?? '',
                    EventTypeIds: this.joinEventTypeIds(filterEventTypes ?? [])
                });

                const result = ensureQuerySuccess('get events from sequence number', response).map(event => this.toClientAppendedEvent(event));
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    /** @inheritdoc */
    async compensate(compensationFor: EventSequenceNumber, event: object, options?: CompensateOptions): Promise<AppendResult> {
        causationManager.add(CausationType.compensate, { compensationFor: compensationFor.value.toString() });
        const prepared = prepareSingleAppend({ event }, options, this._checkSubclassMembers);
        const { eventType, correlationId, content, tags, causationChain, identity } = prepared;
        const metricAttributes = { ...this.sequenceMetricAttributes, [names.attributes.eventTypeId]: eventType.id.value };

        return observeOperation('compensate', async span => {
            this.setSequenceAttributes(span);
            setSequenceNumber(span, compensationFor.value);
            setTelemetryAttribute(span, 'eventTypeId', eventType.id.value);
            setTelemetryAttribute(span, 'eventTypeGeneration', eventType.generation.value);
            const startTime = performance.now();
            try {
                const response = ensureCommandResponse('compensate event', await this._connection.eventSequences.compensate({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    CompensationFor: compensationFor.value,
                    EventType: {
                        Id: eventType.id.value,
                        Generation: eventType.generation.value,
                        Tombstone: eventType.tombstone
                    },
                    Content: content,
                    CorrelationId: toContractsGuid(correlationId),
                    Tags: tags,
                    Occurred: toContractsOccurred(options?.occurred),
                    Causation: toContractsCausation(causationChain),
                    CausedBy: toContractsCausedBy(identity)
                }));
                const result = this.mapAppendResponse(
                    response.SequenceNumber,
                    response.ConstraintViolations ?? [],
                    response.Errors ?? [],
                    response.ConcurrencyViolation
                );
                span.setStatus({ code: SpanStatusCode.OK });
                this.recordAppendMetrics(result, {
                    eventCount: 1, durationInSeconds: (performance.now() - startTime) / 1000, attributes: metricAttributes
                }, this.sequenceMetricAttributes);
                return result;
            } catch (error) {
                recordSafeException(span, error);
                ChronicleConventionMetrics.appendErrors.add(1, this.sequenceMetricAttributes);
                throw error;
            } finally {
                span.end();
            }
        }, correlationId);
    }

    /** @inheritdoc */
    async scheduleAppend(key: string, due: Date, eventSourceId: string, event: object, options?: ScheduleAppendOptions): Promise<ScheduleAppendResult> {
        await this.requireScheduledAppends();
        if (key.trim() === '') throw new Error('A schedule key must not be empty or blank');
        const routing = resolveSingleRouting(this._eventSources, options);
        const prepared = prepareSingleAppend({ event }, options, this._checkSubclassMembers);
        const { eventType, correlationId, content, tags, namedTags, causationChain, identity, subject } = prepared;

        const response = ensureCommandResponse('schedule append', await this._connection.eventSequences.scheduleAppend({
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            Key: key,
            Due: { Value: due.toISOString() },
            EventSourceId: eventSourceId,
            EventSourceType: routing?.sourceType ?? options?.sourceType ?? '',
            EventStreamType: routing?.streamType ?? options?.streamType ?? '',
            EventStreamId: options?.streamId ?? '',
            EventType: {
                Id: eventType.id.value,
                Generation: eventType.generation.value,
                Tombstone: eventType.tombstone
            },
            Content: content,
            NamedTags: toContractsNamedTags(this._resolveEventTags(this.id, eventSourceId, event, namedTags)),
            CorrelationId: toContractsGuid(correlationId),
            Tags: tags,
            Occurred: toContractsOccurred(options?.occurred),
            Subject: subject ?? eventSourceId,
            Causation: toContractsCausation(causationChain),
            CausedBy: toContractsCausedBy(identity),
            EventSource: routing?.eventSource ?? ''
        }));
        const status = toScheduleAppendStatus(response.Status);
        return {
            status,
            revision: response.Revision,
            errors: response.Errors ?? [],
            isScheduled: status === ScheduleAppendStatus.scheduled || status === ScheduleAppendStatus.alreadyScheduled
        };
    }

    /** @inheritdoc */
    async appendManyWithSchedules(events: EventForEventSourceId[], schedules: ScheduledEvent[], options?: AppendOptions): Promise<AppendManyWithSchedulesResult> {
        await this.validateScheduledAppendBatch(events, schedules);
        const prepared = prepareBatchAppend(events, options, undefined, { checkSubclassMembers: this._checkSubclassMembers });
        const { eventsForEventSourceIds, appendOptions, correlationId, concurrencyScopes, eventsToAppend } = prepared;
        const wireEvents: WireBatchEvent[] = eventsToAppend;
        const routings = eventsForEventSourceIds.map(event => resolveBatchRouting(this._eventSources, event, appendOptions));
        validateConcurrencyScopeRoutes(concurrencyScopes, eventsForEventSourceIds, routings);
        this.applyBatchRouting(wireEvents, routings);
        this.enrichBatchTags(prepared);
        await this.verifyNamedTagBatch(prepared, routings);
        const scheduledEvents = schedules.map(schedule => this.toScheduledEventContract(schedule, appendOptions));

        return observeOperation('appendMany', async span => {
            this.setSequenceAttributes(span);
            setTelemetryAttribute(span, 'eventCount', eventsForEventSourceIds.length);
            try {
                const scopePlans = planConcurrencyScopeStrategies(this._concurrencyScopeStrategy, prepared, routings);
                for (const { eventSourceId, events: scopedEvents, guard } of scopePlans) {
                    concurrencyScopes.set(eventSourceId, await resolveConcurrencyScope(this._concurrencyScopeStrategy,
                        concurrencyScopes.get(eventSourceId), { eventSourceId, events: scopedEvents, options: appendOptions, readTail: this.tailReader }, guard));
                }
                const response = ensureCommandResponse('append many events with schedules', await this.sendAppendMany(prepared, wireEvents, scheduledEvents));
                const results = this.toAppendManyResults(response, prepared);
                span.setStatus({ code: SpanStatusCode.OK });
                const errors = response.Errors ?? [];
                const isSuccess = results.every(result => result.isSuccess) && errors.length === 0;
                return {
                    events: results,
                    schedules: isSuccess ? (response.Schedules ?? []).map(toScheduleAppendResult) : [],
                    errors,
                    isSuccess
                };
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        }, correlationId);
    }

    private async validateScheduledAppendBatch(events: EventForEventSourceId[], schedules: ScheduledEvent[]): Promise<void> {
        if (!await this._connection.hasKernelCapability(appendWithSchedulesCapability)) throw new ScheduledAppendsNotSupported();
        if (events.length === 0) throw new Error('An append that carries scheduled appends needs at least one event');
        if (schedules.some(schedule => schedule.key.trim() === '')) throw new Error('A schedule key must not be empty or blank');
        if (new Set(schedules.map(schedule => schedule.key)).size !== schedules.length) throw new Error('A key can be scheduled only once in an append');
    }

    private toScheduledEventContract(schedule: ScheduledEvent, options: AppendOptions | undefined) {
        const eventConstructor = schedule.event.constructor;
        const eventType = getEventTypeFor(eventConstructor);
        const tags = mergeTags(getTagsFor(schedule.event.constructor as Function), schedule.tags, options?.tags);
        const routing = resolveScheduleRouting(this._eventSources, schedule, options);
        const request = {
            Key: schedule.key,
            Due: { Value: schedule.due.toISOString() },
            Event: {
                EventSourceId: schedule.eventSourceId,
                // A schedule's own routing wins; without it, the shared options apply as they do to the immediate events.
                EventSourceType: routing?.sourceType ?? schedule.eventSourceType ?? options?.sourceType ?? '',
                EventStreamType: routing?.streamType ?? schedule.eventStreamType ?? options?.streamType ?? '',
                EventStreamId: schedule.eventStreamId ?? options?.streamId ?? '',
                EventType: { Id: eventType.id.value, Generation: eventType.generation.value, Tombstone: eventType.tombstone },
                Content: JsonSerializer.serialize(schedule.event),
                Tags: tags,
                NamedTags: toContractsNamedTags(getPreparedEventTags(schedule)
                    ?? this._resolveEventTags(this.id, schedule.eventSourceId, schedule.event, mergeNamedTags(options?.namedTags))),
                Occurred: toContractsOccurred(schedule.occurred),
                Subject: schedule.subject ?? options?.subject ?? resolveEventSubject(schedule.event) ?? schedule.eventSourceId,
                Causation: toContractsCausation(causationManager.getCurrentChain()),
                EventSource: routing?.eventSource ?? ''
            }
        };
        this._checkSubclassMembers(schedule.event, eventConstructor);
        return request;
    }

    /** @inheritdoc */
    async cancelScheduledAppend(key: string): Promise<CancelScheduledAppendResult> {
        await this.requireScheduledAppends();
        const response = ensureCommandResponse('cancel scheduled append', await this._connection.eventSequences.cancelScheduledAppend({
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            Key: key
        }));
        const status = toCancelScheduledAppendStatus(response.Status);
        return {
            status,
            isCancelled: status === CancelScheduledAppendStatus.cancelled || status === CancelScheduledAppendStatus.alreadyCancelled
        };
    }

    /** @inheritdoc */
    async getScheduledAppend(key: string): Promise<ScheduledAppend | undefined> {
        await this.requireScheduledAppends();
        const snapshot = ensureQuerySuccess('get scheduled append', await this._connection.eventSequences.getScheduledAppend({
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            Key: key
        }));
        return snapshot ? toScheduledAppend(snapshot) : undefined;
    }

    /** @inheritdoc */
    async getScheduledAppends(query?: ScheduledAppendsQuery): Promise<ScheduledAppend[]> {
        await this.requireScheduledAppends();
        const snapshots = ensureQuerySuccess('get scheduled appends', await this._connection.eventSequences.getScheduledAppends({
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            EventSourceId: query?.eventSourceId ?? '',
            State: toStateFilter(query?.state),
            Limit: query?.limit ?? 0
        }));
        return (snapshots ?? []).map(toScheduledAppend);
    }

    private async requireScheduledAppends(): Promise<void> {
        if (!await this._connection.hasKernelCapability(scheduledAppendsCapability)) throw new ScheduledAppendsNotSupported();
    }

    /** @inheritdoc */
    async revise(sequenceNumber: EventSequenceNumber, event: object): Promise<void> {
        const eventConstructor = event?.constructor;
        const type = eventConstructor ? getEventTypeMetadata(event.constructor)?.eventType : undefined;
        if (!type) throw new Error('A revision requires a known event type.');
        const { id, generation, tombstone } = type;
        // Like Chronicle for .NET, a revision carries the content as given: event enrichment providers do not run.
        const request = {
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            SequenceNumber: sequenceNumber.value,
            EventType: { Id: id.value, Generation: generation.value, Tombstone: tombstone },
            Content: JsonSerializer.serialize(event),
            Causation: toContractsCausation(causationManager.getCurrentChain()),
            CausedBy: toContractsCausedBy(identityProvider.getCurrent())
        };
        this._checkSubclassMembers(event, eventConstructor);
        const response = await this._connection.eventSequences.revise(request).catch((error: unknown) => {
            if (error instanceof ClientError && error.code === Status.UNIMPLEMENTED) throw new RevisionsNotSupported();
            throw error;
        });
        ensureCommandSuccess('revise event', response);
    }

    /** @inheritdoc */
    async redact(sequenceNumber: EventSequenceNumber, reason: string): Promise<void> {
        causationManager.add(CausationType.redact, { sequenceNumber: sequenceNumber.value.toString() });

        return this.sendRedaction('redact', 'redact event',
            span => setSequenceNumber(span, sequenceNumber.value),
            causedBy => this._connection.eventSequences.redact({
                EventStore: this._eventStoreName,
                Namespace: this._namespace,
                EventSequenceId: this.id.value,
                SequenceNumber: sequenceNumber.value,
                Reason: reason,
                ...causedBy
            }));
    }

    /** @inheritdoc */
    async redactForEventSource(eventSourceId: string, reason: string, eventTypes?: Constructor[]): Promise<void> {
        causationManager.add(CausationType.redactForEventSource, { eventSourceId });
        const wireEventTypeIds = (eventTypes ?? []).map(constructor => getEventTypeFor(constructor as unknown as Function).id.value);

        return this.sendRedaction('redactForEventSource', 'redact event source',
            span => setEventSourceId(span, eventSourceId, this._telemetry),
            causedBy => this._connection.eventSequences.redactForEventSource({
                EventStore: this._eventStoreName,
                Namespace: this._namespace,
                EventSequenceId: this.id.value,
                EventSourceId: eventSourceId,
                Reason: reason,
                EventTypes: wireEventTypeIds,
                ...causedBy
            }));
    }

    /** @inheritdoc */
    async copy(sourceId: string, targetId: string, ...eventTypes: Constructor[]): Promise<Guid> {
        const wireEventTypeIds = eventTypes.map(constructor => getEventTypeFor(constructor as unknown as Function).id.value);

        return observeOperation('copyForEventSource', async span => {
            this.setSequenceAttributes(span);
            setEventSourceId(span, sourceId, this._telemetry);
            try {
                const response = await this._connection.eventSequences.copyEventsForEventSource({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    SourceId: sourceId,
                    TargetId: targetId,
                    EventTypes: wireEventTypeIds
                });

                const jobId = fromContractsGuid(ensureCommandResponse('copy events for event source', response));
                span.setStatus({ code: SpanStatusCode.OK });
                return jobId;
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    private async sendRedaction(
        operationName: 'redact' | 'redactForEventSource',
        description: string,
        describeSpan: (span: Span) => void,
        send: (causedBy: { Causation: ReturnType<typeof toContractsCausation>; CausedBy: object }) => Promise<CallResultLike>
    ): Promise<void> {
        const causationChain = causationManager.getCurrentChain();
        const identity = identityProvider.getCurrent();

        return observeOperation(operationName, async span => {
            this.setSequenceAttributes(span);
            describeSpan(span);
            try {
                const causedBy = {
                    Causation: toContractsCausation(causationChain),
                    CausedBy: toContractsCausedBy(identity)
                };
                ensureCommandSuccess(description, await send(causedBy));
                span.setStatus({ code: SpanStatusCode.OK });
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    /**
     * Resolves which registered event type classes a given observer (reactor/reducer) type handles,
     * using the same naming convention the observation runtimes use to dispatch events to handler
     * methods: an event type named `SomethingHappened` dispatches to a method named `somethingHappened`.
     */
    private getEventTypesHandledBy(observerType: Constructor): Constructor[] {
        const prototype = (observerType as unknown as Function).prototype as Record<string, unknown>;
        const eventTypeClasses = TypeDiscoverer.default.getTypesByDecoratorType(DecoratorType.EventType);

        return eventTypeClasses.filter(eventTypeClass => {
            const className = (eventTypeClass as unknown as Function).name;
            const methodName = className.charAt(0).toLowerCase() + className.slice(1);
            return typeof prototype[methodName] === 'function';
        });
    }

    /** @inheritdoc */
    completeStream(eventStreamType: string, eventStreamId: string): Promise<CompleteStreamResult>;
    /** @inheritdoc */
    completeStream(scope: ClosedStreamScope, expectedTailSequenceNumber?: EventSequenceNumber): Promise<CompleteStreamResult>;
    async completeStream(scopeOrType: ClosedStreamScope | string, expectedTailOrId?: EventSequenceNumber | string): Promise<CompleteStreamResult> {
        if (typeof scopeOrType !== 'string') {
            return this.completeScopedStream(scopeOrType, expectedTailOrId as EventSequenceNumber | undefined);
        }
        const eventStreamType = scopeOrType;
        const eventStreamId = expectedTailOrId as string;
        return observeOperation('completeStream', async span => {
            this.setSequenceAttributes(span);
            setTelemetryAttribute(span, 'eventStreamType', eventStreamType);
            setTelemetryAttribute(span, 'eventStreamId', eventStreamId);
            try {
                const response = await this._connection.eventSequences.completeStream({
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    EventStreamType: eventStreamType,
                    EventStreamId: eventStreamId
                });

                const completeStreamResponse = ensureCommandResponse('complete stream', response);
                const result: CompleteStreamResult = completeStreamResponse.IsSuccess
                    ? { isSuccess: true, sequenceNumber: new EventSequenceNumber(completeStreamResponse.SequenceNumber ?? 0n) }
                    : { isSuccess: false, error: this.toClientCompleteStreamError(completeStreamResponse.Error) };

                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                recordSafeException(span, error);
                throw error;
            } finally {
                span.end();
            }
        });
    }

    private completeScopedStream(scope: ClosedStreamScope, expectedTail?: EventSequenceNumber): Promise<CompleteStreamResult> {
        return this.observeSequenceOperation('completeStream', ClosedStreamScopesNotSupported, async () => {
            // The proto3 serializer omits zero, which the kernel would treat as no tail guard.
            if (expectedTail?.value === 0n) throw new RangeError('Expected tail sequence number zero cannot be represented for scoped stream completion.');
            const response = await this._connection.eventSequences.completeStreamScope({
                ...this.closedStreamRequest(scope),
                ExpectedTailSequenceNumber: expectedTail?.value
            });
            return toScopedCompleteStreamResult(ensureCommandResponse('complete stream scope', response));
        });
    }

    /** @inheritdoc */
    isStreamCompleted(eventStreamType: string, eventStreamId: string): Promise<boolean>;
    /** @inheritdoc */
    isStreamCompleted(scope: ClosedStreamScope): Promise<boolean>;
    isStreamCompleted(scopeOrType: ClosedStreamScope | string, eventStreamId?: string): Promise<boolean> {
        const scope = typeof scopeOrType === 'string'
            ? ClosedStreamScope.forStream(scopeOrType || 'All', eventStreamId || 'Default')
            : scopeOrType;
        return this.observeSequenceOperation('isStreamCompleted', ClosedStreamScopesNotSupported, async () => {
            const response = await this._connection.eventSequences.isStreamScopeCompleted(this.closedStreamRequest(scope));
            return ensureQuerySuccess('check stream completion', response)!.IsCompleted;
        });
    }

    /** @inheritdoc */
    getClosedStreams(within?: ClosedStreamScope): Promise<ClosedStream[]> {
        return this.observeSequenceOperation('getClosedStreams', ClosedStreamScopesNotSupported, async () => {
            const response = await this._connection.eventSequences.closedStreams(this.closedStreamRequest(within));
            return ensureQuerySuccess('get closed streams', response).map(toClosedStream);
        });
    }

    private closedStreamRequest(scope?: ClosedStreamScope) {
        return {
            EventStore: this._eventStoreName,
            Namespace: this._namespace,
            EventSequenceId: this.id.value,
            EventSourceId: scope?.eventSourceId ?? '',
            EventSourceType: scope?.eventSourceType ?? '',
            EventStreamType: scope?.eventStreamType ?? '',
            EventStreamId: scope?.eventStreamId ?? ''
        };
    }

    private setSequenceAttributes(span: Span): void {
        setTelemetryAttribute(span, 'eventStore', this._eventStoreName);
        setTelemetryAttribute(span, 'namespace', this._namespace);
        setTelemetryAttribute(span, 'eventSequenceId', this.id.value);
    }

    private async verifyZeroContinuation(page: EventSequencePage, request: PageRequest, options?: { signal?: AbortSignal }): Promise<EventSequencePage> {
        if (page.next?.value !== 0n) return page;

        const { window } = toPageWindow({ count: 1, until: page.next });
        const probe = await this._connection.eventSequences.page({ ...request, ...window }, options);
        const firstMatch = ensureQuerySuccess('get event sequence page', probe)!.Events[0];
        return firstMatch?.Context?.SequenceNumber === 0n ? page : { ...page, next: undefined, hasMore: false };
    }

    private observeSequenceOperation<T>(
        operation: keyof typeof names.conventionSpans,
        unsupported: new () => Error,
        read: (span: Span) => Promise<T>
    ): Promise<T> {
        return observeOperation(operation, async span => {
            this.setSequenceAttributes(span);
            try {
                const result = await read(span);
                span.setStatus({ code: SpanStatusCode.OK });
                return result;
            } catch (error) {
                const failure = error instanceof ClientError && error.code === Status.UNIMPLEMENTED ? new unsupported() : error;
                recordSafeException(span, failure);
                throw failure;
            } finally {
                span.end();
            }
        });
    }

    private toClientCompleteStreamError(error: number): CompleteStreamError {
        // Mirrors the C# client's switch: any wire value other than DefaultStreamCannotBeCompleted
        // (including UNRECOGNIZED) is treated as AlreadyCompleted.
        return error === WireCompleteStreamError.DefaultStreamCannotBeCompleted
            ? CompleteStreamError.DefaultStreamCannotBeCompleted
            : CompleteStreamError.AlreadyCompleted;
    }

    private joinEventTypeIds(eventTypes: Constructor[]): string {
        return eventTypes.map(constructor => getEventTypeFor(constructor as unknown as Function).id.value).join(',');
    }

    private toClientAppendedEvent(wireEvent: ContractsAppendedEvent): AppendedEvent {
        const context = toClientEventContext(wireEvent.Context!);
        return {
            context,
            eventType: context.eventType,
            content: JSON.parse(wireEvent.Content) as Record<string, unknown>,
            ...(wireEvent.ErasedProperties?.length ? { erasedProperties: [...wireEvent.ErasedProperties] } : {})
        };
    }

    private mapAppendResponse(
        sequenceNumber: ContractsAppendResponse['SequenceNumber'],
        constraintViolations: ContractsAppendResponse['ConstraintViolations'],
        errors: ContractsAppendResponse['Errors'],
        concurrencyViolation: ContractsAppendResponse['ConcurrencyViolation'],
        hasIdempotencyConflicts = false
    ): AppendResult {
        return createAppendResult(sequenceNumber, constraintViolations, errors, concurrencyViolation,
            this._resolveConstraintMessage, (sequence, success, options) => this.waitForObserverCompletion(sequence, success, options), hasIdempotencyConflicts);
    }

    private mapIdempotentAppendResult(
        { SequenceNumber, ConstraintViolations, Errors, ConcurrencyViolation, Outcome }: Pick<ContractsAppendOnceResponse,
            'SequenceNumber' | 'ConstraintViolations' | 'Errors' | 'ConcurrencyViolation' | 'Outcome'>,
        idempotencyConflicts: ReadonlyArray<IdempotencyKeyConflict>
    ): IdempotentAppendResult {
        const hasIdempotencyConflicts = idempotencyConflicts.length > 0;
        const result = this.mapAppendResponse(SequenceNumber, ConstraintViolations ?? [], Errors ?? [], ConcurrencyViolation, hasIdempotencyConflicts);
        const outcome = toAppendOutcome(Outcome);
        return { ...result, outcome, idempotencyConflicts, hasIdempotencyConflicts, wasAlreadyAppended: outcome !== AppendOutcome.appended };
    }

    private toAppendManyOnceResults(response: ContractsAppendManyOnceResponse, eventCount: number): IdempotentAppendResult[] {
        const { ConstraintViolations, Errors, ConcurrencyViolations, IdempotencyConflicts = [], Outcomes = [] } = response;
        const idempotencyConflicts = IdempotencyConflicts.map(toIdempotencyConflict);
        const concurrencyViolation = ConcurrencyViolations?.[0];
        return keyedBatchSequenceNumbers(response, eventCount).map((sequenceNumber, index) => this.mapIdempotentAppendResult({
            SequenceNumber: sequenceNumber, ConstraintViolations, Errors,
            ConcurrencyViolation: concurrencyViolation, Outcome: Outcomes[index]
        }, idempotencyConflicts));
    }

    /**
     * Waits for all observers affected by an append to either process up to the given tail sequence
     * number or fail. Backs {@link AppendResult.waitForCompletion}.
     */
    private async waitForObserverCompletion(
        tailSequenceNumber: EventSequenceNumber,
        appendWasSuccessful: boolean,
        options: number | WaitForCompletionOptions = DEFAULT_WAIT_FOR_COMPLETION_TIMEOUT_MS
    ): Promise<WaitForCompletionResult> {
        if (!appendWasSuccessful) {
            return { isSuccess: true, failedPartitions: [] };
        }

        const { timeoutMs, callerSignal } = this.resolveWaitOptions(options);
        if (callerSignal?.aborted) throw callerSignal.reason;

        const controller = new AbortController();
        const forwardAbort = () => controller.abort(callerSignal?.reason);
        callerSignal?.addEventListener('abort', forwardAbort, { once: true });
        const timer = setTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), timeoutMs);
        try {
            const response = await this._connection.observers.waitForCompletion(
                {
                    EventStore: this._eventStoreName,
                    Namespace: this._namespace,
                    EventSequenceId: this.id.value,
                    TailEventSequenceNumber: tailSequenceNumber.value
                },
                { signal: controller.signal });

            return {
                isSuccess: response.IsSuccess,
                failedPartitions: (response.FailedPartitions ?? []).map(failedPartition => toClientFailedPartition(failedPartition))
            };
        } finally {
            clearTimeout(timer);
            callerSignal?.removeEventListener('abort', forwardAbort);
        }
    }

    private resolveWaitOptions(options: number | WaitForCompletionOptions): { timeoutMs: number; callerSignal: AbortSignal | undefined } {
        if (typeof options === 'number') return { timeoutMs: options, callerSignal: undefined };
        return { timeoutMs: options.timeoutMs ?? DEFAULT_WAIT_FOR_COMPLETION_TIMEOUT_MS, callerSignal: options.signal };
    }

    private readonly tailReader = (source?: string, sourceType?: string, streamType?: string, streamId?: string) =>
        this.getTailSequenceNumber(source, sourceType, streamType, streamId);

    private toContractConcurrencyScope(scope?: ConcurrencyScope) {
        const expectsNoMatchingEvent = scope?.sequenceNumber === EventSequenceNumber.beforeFirst.value;
        return {
            SequenceNumber: expectsNoMatchingEvent
                ? EventSequenceNumber.unset.value
                : scope?.sequenceNumber ?? EventSequenceNumber.unset.value,
            ExpectsNoMatchingEvent: expectsNoMatchingEvent,
            EventSourceId: scope?.eventSourceId ?? false,
            EventStreamType: scope?.eventStreamType ?? '',
            EventStreamId: scope?.eventStreamId ?? '',
            EventSourceType: scope?.eventSourceType ?? '',
            EventTypes: toContractsEventTypes(scope)
        };
    }
}

/**
 * Converts an optional occurrence time into the contracts timestamp shape.
 * @param occurred - The occurrence time, if any.
 * @returns The contracts timestamp, or undefined when no time was given.
 */
function toContentVerificationResult(result: ContractsContentVerificationResult): ContentVerificationResult {
    switch (result) {
        case ContractsContentVerificationResult.Equal: return ContentVerificationResult.equal;
        case ContractsContentVerificationResult.Different: return ContentVerificationResult.different;
        default: return ContentVerificationResult.unavailable;
    }
}

function toContractsOccurred(occurred: Date | undefined): { Value: string } | undefined {
    return occurred === undefined ? undefined : { Value: occurred.toISOString() };
}

/**
 * Converts the event types of a concurrency scope into the contracts shape.
 * @param scope - The concurrency scope, if any.
 * @returns The contracts event types.
 */
function toContractsEventTypes(scope: ConcurrencyScope | undefined) {
    return (scope?.eventTypes ?? []).map(eventType => ({
        Id: eventType.id.value,
        Generation: eventType.generation.value,
        Tombstone: eventType.tombstone
    }));
}

/**
 * Converts structured named tags into the sequence contract shape.
 * @param namedTags - The validated named tags.
 * @returns The wire named tags.
 */
function toContractsNamedTags(namedTags: readonly NamedTag[]): { Name: string; Value: string }[] {
    return namedTags.map(tag => ({ Name: tag.name, Value: tag.value }));
}

/**
 * Converts an {@link Identity} into the CausedBy shape used by Chronicle contracts.
 * @param identity - The identity to convert.
 * @returns The contracts CausedBy object.
 */
function toContractsCausedBy(identity: Identity): object {
    const result: Record<string, unknown> = {
        Subject: identity.subject,
        Name: identity.name,
        UserName: identity.userName,
        OnBehalfOf: undefined
    };
    if (identity.onBehalfOf !== undefined) {
        result.OnBehalfOf = toContractsCausedBy(identity.onBehalfOf);
    }
    return result;
}

function validateKeyedGuardedAppend(events: EventForEventSourceId[], idempotencyKeys: readonly string[]): void {
    if (idempotencyKeys.length !== events.length) throw new RangeError('A keyed guarded append requires one idempotency key per event.');
    idempotencyKeys.forEach(validateIdempotencyKey);
    events.forEach(({ event }) => validateIdempotentAppendEvent(event));
}

function toGuardedOutcome(response: ContractsAppendManyOnceResponse | undefined): { concurrencyViolations: ConcurrencyViolation[]; isSuccess: boolean } {
    const concurrencyViolations = (response?.ConcurrencyViolations ?? []).map(mapConcurrencyViolation);
    return { concurrencyViolations, isSuccess: (response?.IsSuccess ?? false) && concurrencyViolations.length === 0 };
}
