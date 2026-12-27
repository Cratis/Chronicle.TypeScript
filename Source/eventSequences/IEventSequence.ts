// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import type { Constructor } from '@cratis/fundamentals';
import type { Guid } from '../connection/Guid.js';
import type { AppendedEvent } from '../events/AppendedEvent.js';
import type { IEventImport } from '../imports/IEventImport.js';
import type { ImportOptions } from '../imports/ImportOptions.js';
import type { ImportResult } from '../imports/ImportResult.js';
import { AppendedEventWithResult } from './AppendedEventWithResult.js';
import { AppendOptions } from './AppendOptions.js';
import { CompensateOptions } from './CompensateOptions.js';
import type { ClosedStream } from './ClosedStream.js';
import type { ClosedStreamScope } from './ClosedStreamScope.js';
import type { ContentVerificationResult } from './ContentVerificationResult.js';
import type { PreparedEvent } from './PreparedEvent.js';
import { CompleteStreamResult } from './CompleteStreamResult.js';
import { EventForEventSourceId } from './EventForEventSourceId.js';
import { AppendResult } from './AppendResult.js';
import type { IdempotentAppendResult } from './IdempotentAppendResult.js';
import { EventSequenceId } from './EventSequenceId.js';
import { EventSequenceNumber } from './EventSequenceNumber.js';
import type { EventMetadata } from './EventMetadata.js';
import type { EventSequenceFilter } from './EventSequenceFilter.js';
import type { EventSequencePage } from './EventSequencePage.js';
import type { EventSequencePageRequest } from './EventSequencePageRequest.js';
import { ITransactionalEventSequence } from './ITransactionalEventSequence.js';
import type {
    AppendManyWithSchedulesResult,
    CancelScheduledAppendResult,
    ScheduleAppendOptions,
    ScheduleAppendResult,
    ScheduledAppend,
    ScheduledAppendsQuery,
    ScheduledEvent
} from './ScheduledAppends.js';

/**
 * Defines the API surface for an event sequence.
 */
export interface IEventSequence {
    /** The unique identifier of this event sequence. */
    readonly id: EventSequenceId;

    /** Gets the connected kernel version, when available, after checking contract compatibility. */
    getKernelVersion?(): Promise<string | undefined>;

    /** Whether the connected kernel advertises a capability, such as appending with schedules, when available. */
    hasKernelCapability?(capability: string): Promise<boolean>;

    /** Transactional append operations for this event sequence. */
    readonly transactional: ITransactionalEventSequence;

    /**
     * A hot, multicast async iterable that yields the events appended through this specific
     * {@link IEventSequence} instance, together with their result, after each {@link append} or
     * {@link appendMany} call completes (whether it succeeded or failed). A single-event append
     * yields an array of one element; a batch append yields the full batch. Keyed appends
     * do not publish events already appended by a previous call.
     * @remarks
     * This does not fire for transactional appends through `transactional`. Values are only
     * published while at least one consumer is iterating — there is no replay buffer, so a
     * consumer that starts iterating after an append misses it.
     */
    readonly appendOperations: AsyncIterable<AppendedEventWithResult[]>;

    /**
     * Appends a single event to the event sequence.
     * @param eventSourceId - The identifier of the event source.
     * @param event - The event to append.
     * @param options - Optional append options.
     * @returns The result of the append operation.
     */
    append(eventSourceId: string, event: object, options?: AppendOptions): Promise<AppendResult>;

    /**
     * Appends multiple events to the event sequence.
     * @param eventSourceId - The identifier of the event source.
     * @param events - The events to append.
     * @param options - Optional append options.
     * @returns The results of the append operations, one per event.
     */
    appendMany(eventSourceId: string, events: object[], options?: AppendOptions): Promise<AppendResult[]>;

    /**
     * Appends multiple events to the event sequence, each with its own event source identifier.
     * @param events - The events paired with their event source identifiers.
     * @param options - Optional append options.
     * @returns The results of the append operations, one per event.
     */
    appendMany(events: EventForEventSourceId[], options?: AppendOptions): Promise<AppendResult[]>;

    /**
     * Appends a single event once for the given idempotency key.
     * @param eventSourceId - The identifier of the event source.
     * @param event - The event to append, decorated with `@eventType`.
     * @param idempotencyKey - A stable key of 1 to 512 characters. Do not include personal data.
     * @param options - Optional append options.
     * @returns The append result, including whether this call wrote the event or reused the key.
     * @throws {@link IdempotentAppendsNotSupported} when keyed appends are unsupported or unverified,
     * or the transport changes before dispatch.
     */
    appendOnce(eventSourceId: string, event: object, idempotencyKey: string, options?: AppendOptions): Promise<IdempotentAppendResult>;

    /**
     * Appends a batch once, deriving an idempotency key for each event from its zero-based position.
     * Keep the same event order when retrying.
     * @param eventSourceId - The identifier of the event source.
     * @param events - The events to append, each decorated with `@eventType`.
     * @param idempotencyKey - A stable batch key of 1 to 512 characters. Do not include personal data.
     * @param options - Optional append options shared by the events.
     * @returns One result per event, in order, with any key conflicts for the whole batch.
     * @throws {@link IdempotentAppendsNotSupported} when keyed appends are unsupported or unverified,
     * or the transport changes before dispatch.
     */
    appendManyOnce(eventSourceId: string, events: object[], idempotencyKey: string, options?: AppendOptions): Promise<IdempotentAppendResult[]>;

    /**
     * Requests a revision of an existing event, retaining its original content in history.
     * The kernel applies an accepted revision asynchronously.
     * @param sequenceNumber - The sequence number of the existing event.
     * @param event - The revised content, as a decorated event with the same event type ID.
     * @remarks Event enrichment providers do not run for a revision; the content is sent as given.
     * @throws {@link RevisionsNotSupported} when the kernel does not serve event revisions.
     */
    revise(sequenceNumber: EventSequenceNumber, event: object): Promise<void>;

    /**
     * Imports events into the event sequence through a resumable import session.
     * @param events - The events, in the order they are to be committed. They are read lazily as they are uploaded,
     * so the whole source is never held in memory.
     * @param options - Optional {@link ImportOptions}, including an `AbortSignal` that cancels the import and an
     * `onProgress` callback.
     * @returns The {@link ImportResult}.
     * @remarks
     * Every event is validated before any is committed. With the default `OnInvalidEvent.Reject` an import with an
     * invalid event commits nothing and reports the event by its index. Each event keeps its occurrence time,
     * correlation, caused-by identity, subject, tags and generation, and gets a new sequence number.
     * @throws {@link ImportsNotSupported} when the kernel does not serve imports.
     */
    import(events: AsyncIterable<EventForEventSourceId> | Iterable<EventForEventSourceId>, options?: ImportOptions): Promise<ImportResult>;

    /**
     * Begins an explicit import session, for producers that are not a single stream.
     * @param options - Optional {@link ImportOptions}.
     * @returns The {@link IEventImport} to add events to and complete.
     */
    beginImport(options?: ImportOptions): Promise<IEventImport>;

    /**
     * Reattaches to an import session by its identifier, to continue after the chunks the kernel already acknowledged.
     * @param importId - The identifier of the import.
     * @param options - Optional {@link ImportOptions}; the import keeps the `onInvalid` it began with.
     * @returns The {@link IEventImport}; its `eventsAcknowledged` says how many events to skip.
     */
    beginImport(importId: string | Guid, options?: ImportOptions): Promise<IEventImport>;

    /**
     * Gets the next sequence number that will be assigned to the next appended event.
     * @returns The next sequence number.
     */
    getNextSequenceNumber(): Promise<EventSequenceNumber>;

    /**
     * Gets the tail sequence number (the number of the most recently appended event).
     * @param eventSourceId - Optional event source identifier to filter by.
     * @param eventSourceType - Optional event source type to filter by.
     * @param eventStreamType - Optional event stream type to filter by.
     * @param eventStreamId - Optional event stream identifier to filter by.
     * @param filterEventTypes - Optional collection of event type constructors to filter by.
     * @returns The tail sequence number.
     * @remarks
     * An omitted dimension does not narrow the read - it is not the legacy `Default` route. The kernel
     * resolves an append that carried no route to source type `Default`, stream type `All`, and stream
     * identifier `Default`, so narrowing to `Default` would hide those events. Pass every dimension
     * explicitly to scope the read to a single stream.
     */
    getTailSequenceNumber(
        eventSourceId?: string,
        eventSourceType?: string,
        eventStreamType?: string,
        eventStreamId?: string,
        filterEventTypes?: Constructor[]
    ): Promise<EventSequenceNumber>;

    /**
     * Gets the tail sequence number for a specific observer (reactor/reducer) type, based on the
     * tail of the event types the observer handles.
     * @param observerType - The observer (reactor/reducer) type to get the tail sequence number for.
     * @returns The tail sequence number.
     */
    getTailSequenceNumberForObserver(observerType: Constructor): Promise<EventSequenceNumber>;

    /**
     * Determines whether there are events for a given event source identifier.
     * @param eventSourceId - The event source identifier to check.
     * @returns True if there are events for the given event source.
     */
    hasEventsFor(eventSourceId: string): Promise<boolean>;

    /**
     * Gets all events for a specific event source, optionally filtered to specific event types.
     * @param eventSourceId - The event source identifier to get events for.
     * @param eventTypes - Collection of event type constructors to filter by.
     * @param eventStreamType - Optional event stream type to narrow to. Omitted does not narrow.
     * @param eventStreamId - Optional event stream identifier to narrow to. Omitted does not narrow.
     * @param eventSourceType - Optional event source type to filter by.
     * @returns A collection of appended events.
     * @remarks
     * An omitted dimension does not narrow the read - it is not the legacy `Default` route. The kernel
     * resolves an append that carried no route to source type `Default`, stream type `All` and stream
     * identifier `Default`, so narrowing to `Default` would hide those events.
     */
    getForEventSourceIdAndEventTypes(
        eventSourceId: string,
        eventTypes: Constructor[],
        eventStreamType?: string,
        eventStreamId?: string,
        eventSourceType?: string
    ): Promise<AppendedEvent[]>;

    /**
     * Reads a bounded page of events with inclusive sequence-number bounds.
     * @param request - Page size (1–1000), direction, bounds and optional filters.
     * @param options - Optional cancellation signal for the read.
     * @returns The events and the inclusive starting point of the next page, if available.
     */
    getPage(request: EventSequencePageRequest, options?: { signal?: AbortSignal }): Promise<EventSequencePage>;

    /**
     * Reads up to the given number of events from the tail, newest first.
     * @param count - Page size between 1 and 1000.
     * @param filter - Optional filters applied before limiting the result.
     * @param options - Optional cancellation signal for the read.
     * @returns The events and the inclusive starting point of the next backward page, if available.
     */
    getLatest(count: number, filter?: EventSequenceFilter, options?: { signal?: AbortSignal }): Promise<EventSequencePage>;

    /**
     * Reads metadata without payload for an event at a sequence number.
     * @param sequenceNumber - The event's sequence number.
     * @returns The metadata, or undefined if there is no event at the sequence number.
     */
    getMetadataAt(sequenceNumber: EventSequenceNumber): Promise<EventMetadata | undefined>;

    /**
     * Reads metadata without payload for at most 500 event locators, before deduplication.
     * @param sequenceNumbers - The event sequence numbers to look up.
     * @returns The metadata keyed by bigint sequence number, omitting missing events.
     */
    getMetadataAt(sequenceNumbers: Iterable<EventSequenceNumber>): Promise<Map<bigint, EventMetadata>>;

    /**
     * Reads events from a sequence number, including erased property paths when available.
     * Empty metadata is not proof of no erasure; original, revision and generational content are not covered.
     * @param sequenceNumber - The inclusive first sequence number to read from.
     * @param eventSourceId - Optional event source identifier to filter by.
     * @param filterEventTypes - Optional event type constructors to filter by.
     * @returns The appended events and any available erased property paths.
     */
    getFromSequenceNumberWithErasedProperties(
        sequenceNumber: EventSequenceNumber,
        eventSourceId?: string,
        filterEventTypes?: Constructor[]
    ): Promise<AppendedEvent[]>;

    /**
     * Gets all events after and including a given sequence number, optionally filtered by event
     * source identifier and event types.
     * @param sequenceNumber - The sequence number of the first event to get from.
     * @param eventSourceId - Optional event source identifier to filter by.
     * @param filterEventTypes - Optional collection of event type constructors to filter by.
     * @returns A collection of appended events.
     */
    getFromSequenceNumber(
        sequenceNumber: EventSequenceNumber,
        eventSourceId?: string,
        filterEventTypes?: Constructor[]
    ): Promise<AppendedEvent[]>;

    /**
     * Redacts a single event at a specific sequence number.
     * @param sequenceNumber - The sequence number of the event to redact.
     * @param reason - The reason for redacting the event.
     * @returns A promise that resolves when Chronicle has accepted the request. The content is erased afterwards, in the background.
     * @remarks
     * This is a permanent, destructive rewrite of the event's content — typically used to satisfy GDPR
     * or other compliance erasure requirements. It is not a field-level mask.
     */
    redact(sequenceNumber: EventSequenceNumber, reason: string): Promise<void>;

    /**
     * Redacts all events for a specific event source, optionally filtered to specific event types.
     * @param eventSourceId - The event source identifier to redact events for.
     * @param reason - The reason for redacting the events.
     * @param eventTypes - Optional collection of event type constructors to limit the redaction to.
     * @returns A promise that resolves when Chronicle has accepted the request. The content is erased afterwards, in the background.
     * @remarks
     * This is a permanent, destructive rewrite of the events' content — typically used to satisfy GDPR
     * or other compliance erasure requirements. It is not a field-level mask.
     */
    redactForEventSource(eventSourceId: string, reason: string, eventTypes?: Constructor[]): Promise<void>;

    /**
     * Appends a compensating event that offsets an earlier event in this sequence.
     * The compensation is appended to the event source, event stream and subject of the compensated event,
     * so none of them are given. The event type of the compensation must be declared with `@compensationFor`
     * for the type of the compensated event.
     * @param compensationFor - The sequence number of the event to compensate for.
     * @param event - The compensation event instance.
     * @param options - Optional correlation identifier, tags and occurred time. Routing options are not used.
     * @returns The append result. A rejected compensation, such as a missing compensated event or an event type
     * that does not compensate for the type of the compensated event, is reported in `errors`.
     */
    compensate(compensationFor: EventSequenceNumber, event: object, options?: CompensateOptions): Promise<AppendResult>;

    /**
     * Schedules an event to be appended when it is due: the kernel stores the intent durably and appends the event
     * then, so no timer, poller or cron job is needed and nothing is lost when the application restarts.
     * @param key - The key of the schedule, unique in the event sequence. Scheduling a key that is pending replaces it;
     * scheduling the same content again changes nothing; a key whose earlier schedule ended starts a new revision.
     * @param due - When the event is appended. A time in the past is appended as soon as the kernel delivers it.
     * @param eventSourceId - The event source the event is appended to.
     * @param event - The event instance.
     * @param options - Optional routing and metadata, as for an ordinary append.
     * @returns The {@link ScheduleAppendResult}. A rejected event is reported in the result, not thrown.
     * @remarks
     * A schedule is stored intent, not a future event: nothing takes a sequence number or reaches an observer until the
     * event is due. The event is then appended once, as the identity that scheduled it, however delivery repeats. It is
     * held until it is due, so an event type with personal or protected data is rejected.
     * @throws ScheduledAppendsNotSupported When the kernel does not advertise the capability; nothing is sent.
     */
    scheduleAppend(key: string, due: Date, eventSourceId: string, event: object, options?: ScheduleAppendOptions): Promise<ScheduleAppendResult>;

    /**
     * Appends events and schedules appends in one commit: the events and the schedules exist together or not at all.
     * @param events - The events to append, for one or several event sources. At least one.
     * @param schedules - The events to append when they are due. A pending schedule of the same key is replaced.
     * @param options - Optional append options, applied to the events and the scheduled events.
     * @returns The {@link AppendManyWithSchedulesResult}.
     * @remarks
     * Use this where a command records a fact and the moment it ends: `TrialGranted` with a scheduled `TrialExpired`. Two calls
     * fail apart: schedule first and a refused append leaves a schedule for a trial that never started; append first and a crash
     * leaves a trial that never ends.
     *
     * A refused event (a constraint, a concurrency check), a refused schedule (an invalid key, an unregistered event type, personal
     * or protected data) or a key that is being delivered right now refuses the whole call: the result is not a success, and nothing
     * is appended or scheduled. A key can appear once in an append.
     *
     * Named tags on the events and in `options.namedTags` are kept as with `appendMany`; `options.namedTags`, like `options.tags`,
     * also apply to the scheduled events.
     * @throws ScheduledAppendsNotSupported When the kernel does not advertise the `append-with-schedules` capability; nothing is
     * sent, and there is no fallback to two calls.
     * @throws NamedTagsWithRegisteredEventSourceNotSupported When named tags are combined with a registered event source and the
     * kernel version cannot be confirmed to support them; nothing is sent.
     */
    appendManyWithSchedules(events: EventForEventSourceId[], schedules: ScheduledEvent[], options?: AppendOptions): Promise<AppendManyWithSchedulesResult>;

    /**
     * Cancels a scheduled append that is still pending, so its event is never appended.
     * @param key - The key of the schedule.
     * @returns The {@link CancelScheduledAppendResult}.
     * @remarks
     * A cancel and the delivery cannot both win: whichever the kernel commits first decides. A schedule that is already
     * being delivered, or was delivered, is not cancelled, and the result says which.
     * @throws ScheduledAppendsNotSupported When the kernel does not advertise the capability; nothing is sent.
     */
    cancelScheduledAppend(key: string): Promise<CancelScheduledAppendResult>;

    /**
     * Gets a scheduled append.
     * @param key - The key of the schedule.
     * @returns The {@link ScheduledAppend}, or undefined when the key has none.
     * @throws ScheduledAppendsNotSupported When the kernel does not advertise the capability; nothing is sent.
     */
    getScheduledAppend(key: string): Promise<ScheduledAppend | undefined>;

    /**
     * Gets the scheduled appends of the event sequence, earliest due first.
     * @param query - Optionally narrows by event source and state, and limits the number returned.
     * @returns The scheduled appends.
     * @throws ScheduledAppendsNotSupported When the kernel does not advertise the capability; nothing is sent.
     */
    getScheduledAppends(query?: ScheduledAppendsQuery): Promise<ScheduledAppend[]>;

    /**
     * Copies the events of one event source onto another event source in this sequence, by starting a durable kernel job.
     * The copies are appended to the target event source with the original event context preserved by the kernel.
     * @param sourceId - The event source identifier to copy events from.
     * @param targetId - The event source identifier to copy events onto.
     * @param eventTypes - Event type constructors to limit the copy to; when none are given, events of every type are copied.
     * @returns A promise that resolves with the identifier of the started copy job once the kernel has accepted the request.
     * Resolving does not mean the copy has finished.
     * @throws ChronicleCallFailed When the kernel rejects the request.
     */
    copy(sourceId: string, targetId: string, ...eventTypes: Constructor[]): Promise<Guid>;

    /**
     * Completes a stream so that no further events can be appended to it.
     * @param eventStreamType - The event stream type identifying the stream's type.
     * @param eventStreamId - The event stream identifier identifying the stream within the type.
     * @returns The tail sequence number at the moment of completion on success, or a typed error
     * describing why the operation was rejected.
     * @remarks
     * The default stream can never be completed and will return `DefaultStreamCannotBeCompleted`.
     * Completing an already-completed stream returns `AlreadyCompleted` and leaves the stream in its
     * completed state. After a successful completion any subsequent append targeting the same stream
     * results in a constraint violation of type `StreamClosed`.
     */
    completeStream(eventStreamType: string, eventStreamId: string): Promise<CompleteStreamResult>;

    /**
     * Completes the streams matching a nonempty scope of event dimensions.
     * @param scope - The event dimensions to close.
     * @param expectedTailSequenceNumber - If supplied, completes only if the scope's current tail matches this sequence number.
     * @returns The sequence number at completion on success, or the reason completion was refused.
     * @throws RangeError When an expected tail of zero cannot be represented by the wire contract.
     * @throws ClosedStreamScopesNotSupported When the kernel does not support scoped completion.
     * @throws UnknownCompleteStreamError When the kernel reports an unrecognized refusal.
     */
    completeStream(scope: ClosedStreamScope, expectedTailSequenceNumber?: EventSequenceNumber): Promise<CompleteStreamResult>;

    /**
     * Checks whether a stream is completed, using `All` and `Default` for empty type and identifier respectively.
     * @param eventStreamType - The stream's type.
     * @param eventStreamId - The stream's identifier within the type.
     * @returns Whether the stream is completed.
     * @throws ClosedStreamScopesNotSupported When the kernel does not support the query.
     */
    isStreamCompleted(eventStreamType: string, eventStreamId: string): Promise<boolean>;

    /**
     * Checks whether the supplied scope is completed.
     * @param scope - The event dimensions to check.
     * @returns Whether the scope is completed.
     * @throws ClosedStreamScopesNotSupported When the kernel does not support the query.
     */
    isStreamCompleted(scope: ClosedStreamScope): Promise<boolean>;

    /**
     * Lists recorded closures within an optional scope.
     * @param within - The dimensions to filter on; omit to list all closures in the sequence.
     * @returns Matching manual and event-owned closures.
     * @throws ClosedStreamScopesNotSupported When the kernel does not support the query.
     */
    getClosedStreams(within?: ClosedStreamScope): Promise<ClosedStream[]>;

    /**
     * Serializes and enriches an event once, so the same content can be appended and verified later.
     * @param event - The event instance, whose class must be decorated with `@eventType`.
     * @returns A prepared event bound to this event sequence.
     * @remarks
     * Enrichment providers run here and not again at append time. They see an empty `eventSourceId`
     * and a detached event captured before enrichment starts. Properties declared with `@field` are
     * rehydrated normally. Other own data properties are copied when they can be cloned and restored;
     * otherwise they keep their constructor defaults or remain absent. Use `@field` when rehydration
     * needs a custom value type's prototype. The snapshot holds plaintext content; keep it only as long
     * as needed to resolve the append outcome.
     */
    prepare(event: object): Promise<PreparedEvent>;

    /**
     * Appends a prepared event, sending exactly the content captured by {@link prepare}.
     * @param eventSourceId - The event source identifier to append to.
     * @param prepared - The event prepared by this event sequence.
     * @param options - Optional append options. Tags are merged with the prepared event's static tags and
     * `subject` overrides the prepared subject. Correlation, causation and identity are resolved now.
     * @returns The append result.
     * @remarks
     * Concurrency scope strategies, routing and notifications receive a fresh event instance rehydrated from
     * the content captured by {@link prepare} (before enrichment), not the caller's original object.
     * @throws {PreparedEventBelongsToAnotherSequence} When another event sequence prepared the event.
     */
    appendPrepared(eventSourceId: string, prepared: PreparedEvent, options?: AppendOptions): Promise<AppendResult>;

    /**
     * Compares a prepared event with the event stored at a sequence number, for example to resolve an
     * append whose outcome is unknown.
     * @param sequenceNumber - The sequence number of the stored event.
     * @param prepared - The event prepared by this event sequence.
     * @param eventSourceId - Optional event source identifier of the stored event.
     * @returns `equal` or `different`; `unavailable` when the kernel cannot compare, which is never proof
     * of a duplicate. A kernel that does not implement verification also yields `unavailable`.
     * @throws {PreparedEventBelongsToAnotherSequence} When another event sequence prepared the event.
     */
    verifyContent(sequenceNumber: EventSequenceNumber, prepared: PreparedEvent, eventSourceId?: string): Promise<ContentVerificationResult>;
}
