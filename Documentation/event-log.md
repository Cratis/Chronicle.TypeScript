---
title: Event log
description: Where the event log is documented, and TypeScript-specific notes on appending, reading, redacting, and waiting for observers.
sharedTopicBridge: true
---

Append an event to record what happened, then decide whether you need to wait for its consequences. Chronicle's event log is its primary [event sequence](/chronicle/events/). Start with a connected event store and a [registered event type](./event-types.md); [TypeScript client setup](./getting-started.md) covers both. For a non-local server, complete the [connection security setup](./connecting.md#secure-the-connection-with-tls) first.

Call `eventStore.eventLog.append(eventSourceId, event)` with the ID of the source the event belongs to. For an order, that might be `order-123` and an instance of your registered `OrderPlaced` class. The ID groups that order's events; it is not the event type. [Appending events](/chronicle/events/appending/) shows the shared workflow, and [Event sources and streams](./event-sources.md) explains optional named routing.

Inspect the returned `AppendResult.isSuccess` before doing anything that assumes the event was stored. A constraint violation, concurrency violation, or append error is returned in `constraintViolations`, `concurrencyViolation`, or `errors`; it does not automatically throw. Prevalidation and transport failures can still reject the append call. For [a batch](/chronicle/events/appending-many/), `appendMany` returns one result per event, so check each result.

An accepted append does not mean a reactor, reducer, or projection has finished processing it. In a script or test, you can wait on that accepted result with `waitForCompletion()`: inspect `completion.isSuccess` and `completion.failedPartitions`, and handle rejection separately. A timeout or cancellation stops the wait, not the append. Do not append the event again just because the wait ended. The [failed-partitions example](./failed-partitions.md#waiting-for-completion-instead-of-polling) shows these branches together. If you then need current state, [read the model and handle absence](./read-models.md); a successful wait does not promise that a particular model/key exists.

## Append an event or batch once

Use `appendOnce(eventSourceId, event, idempotencyKey, options?)` when a caller may retry an append. An identical retry returns the original sequence number with `wasAlreadyAppended: true` and does not write another event. Reusing the key for different content gives an unsuccessful result with `idempotencyConflicts`, including the existing sequence number and the reason for the refusal. If the original event was erased, a successful retry has outcome `AppendOutcome.alreadyAppendedAfterErasure` and does not recreate it.

Use `appendManyOnce(eventSourceId, events, idempotencyKey, options?)` to key a batch for one event source. The client derives a key for each zero-based position, using the same hash as the .NET client. Retry with the same key and event order. The returned array has one result per event; a rejected batch shares its conflicts across those results. Both methods take the usual `AppendOptions`, including tags, named tags, concurrency, and routing, and carry the current causation and identity. Batch tags follow the TypeScript `appendMany` rules: a type’s static tags apply only to events of that type. Choose a stable key of 1–512 characters and do not put personal data in it.

Both methods reject events without `@eventType` before sending an append. Keyed append requires a kernel that advertises `idempotent-appends` on the same transport used to send the append. If support is absent or unknown, or the transport changes during the capability check or before dispatch, the client throws `IdempotentAppendsNotSupported` without sending the append. It never falls back to ordinary append.

## Revise an event

Call `await eventLog.revise(sequenceNumber, revisedEvent)` with the original sequence number and a decorated event of the same event type ID. This requests an audited correction, preserves the original content in revision history, and does not append a new event to the sequence. The promise resolves when the kernel has accepted the request; the revised content becomes visible on reads asynchronously.

A revision carries the content as you pass it: event enrichment providers do not run, as in Chronicle for .NET. A kernel that does not serve revisions rejects the call with `RevisionsNotSupported`.

## Enriching event content before append

Use `eventEnrichmentProviders` on `ChronicleOptions` to fill schema-defined content fields from client-side context after serialization, such as the namespace that recorded an event. Providers apply to production `append` and both `appendMany` overloads on every event store and event sequence created by that client, including the event log.

```typescript
import { ChronicleClient, ChronicleOptions, eventType, type EventEnrichmentProvider } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType('EnrichedOrderPlaced')
class EnrichedOrderPlaced {
    @field(String) readonly orderNumber: string;
    @field(String) readonly recordedInNamespace: string;

    constructor(orderNumber: string, recordedInNamespace = '') {
        this.orderNumber = orderNumber;
        this.recordedInNamespace = recordedInNamespace;
    }
}

async function appendEnrichedOrder(): Promise<void> {
    const recordNamespace: EventEnrichmentProvider = (content, context) => {
        content.recordedInNamespace = context.namespace;
    };

    const client = new ChronicleClient(ChronicleOptions.fromConnectionString(
        'chronicle://localhost:35000',
        { eventEnrichmentProviders: [recordNamespace] }
    ));
    try {
        const store = await client.getEventStore('Orders', 'sales');
        const result = await store.eventLog.append('order-123', new EnrichedOrderPlaced('123'));
        if (!result.isSuccess) {
            throw new Error('Order was not appended');
        }
    } finally {
        client.dispose();
    }
}
```

A provider receives a mutable serialized JSON object and read-only `EventEnrichmentContext`: the original event, event type, event store, namespace, sequence ID, source ID, and correlation ID. It may add, replace, or remove content properties, including nested values. Keep the result JSON-serializable and compatible with the registered event schema; this is not a way to bypass schema validation. Treat the original event and context as read-only. Routing, tags, subjects, causation, and other append metadata are separate from content and are not changed by enrichment.

Providers may return `void` or `Promise<void>`. They run and are awaited in configured order, each seeing the preceding provider's mutations. Batch events are enriched sequentially in input order, with the complete provider list applied to each event before moving to the next. All enrichment finishes before the append request is sent. A provider that throws or rejects (or content that fails JSON serialization) rejects the append; later providers are not invoked and no append request is sent, including when a later event in a batch fails. Providers' own external side effects are not rolled back.

With no providers, content and append behavior are unchanged. Configuration copies the provider list when options are created; configure it before constructing the client. These callbacks are not run by the synchronous in-process testing client, compensation, or event import.

## TypeScript client notes

- An append without route options leaves the route to the kernel. Clients before this change sent a `Default` route themselves, so existing streams need attention; follow [Preserve existing append routes](./migrate-append-routing.md) before upgrading.
- `AppendOptions` accepts `sourceType`, `streamType`, `streamId`, `subject`, `occurred`, `correlationId`, `tags`, `namedTags`, `concurrencyScope`, and `concurrencyScopes`. Rich batch entries override shared metadata; concurrency scopes remain independent.
- Build a `ConcurrencyScope` as an object literal or with `ConcurrencyScopeBuilder`: `withSequenceNumber`, `expectingNoMatchingEvent`, `withEventSourceId`, `withEventSourceType`, `withEventStreamType`, `withEventStreamId`, `forEventSource(EventSourceClass, stream?, streamId?)` and `withEventType(s)`, then `build()`. `forEventSource` refuses a class without `@eventSource` (`UnknownEventSource`) and a stream the class does not declare (`EventStreamDoesNotBelongToEventSource`), and `withEventType` refuses a class without `@eventType`; repeated event types are kept once. A narrowed scope built without a sequence number expects no matching event; a builder that narrows nothing builds a scope with no expectation. A scope built with `forEventSource(Source, 'Items')` throws `ConcurrencyScopeStreamDoesNotMatchAppend` before anything is sent when the append routes `Source` to another stream; build the scope without `forEventSource` to guard another stream on purpose.
- Structured named tags are `NamedTag` values: a nonblank name and an exact, possibly empty, value. Pass them as `namedTags` on `AppendOptions` (shared by every event) or on an `EventForEventSourceId` entry (that event only). Each event gets its own tags first, then the shared ones, keeping the first occurrence of each exact name and value pair. An invalid tag throws `InvalidNamedTag` before anything is sent. An append that carries named tags uses the kernel's dedicated named-tag call, so a kernel without named-tag support rejects it instead of dropping the tags. Read them back from `context.namedTags` on read and delivered events.
- A batch can combine non-empty named tags with registered `eventSource` entries, on the same or on different events, and every event keeps its event source. This needs Chronicle kernel 19.37.4 or later; older kernels drop the registered event source in such a batch ([kernel issue](https://github.com/Cratis/Chronicle/issues/4603)). The client throws `NamedTagsWithRegisteredEventSourceNotSupported` before sending this combination when the kernel version is older, unknown, or unparseable. With `skipCompatibilityCheck=true` the version is unknown, so this combination also throws. Single appends and batches without this combination are unaffected.
- `eventLog.redact(sequenceNumber, reason)` and `eventLog.redactForEventSource(eventSourceId, reason, eventTypes?)` permanently rewrite an event's (or an entire event source's) content — a destructive GDPR/compliance erasure, never a field-level mask. Read [Event redaction](/chronicle/events/redaction/) before using them.
- `eventLog.copy(sourceId, targetId, ...eventTypes)` starts a durable kernel job that copies the events of one event source onto another and returns the job's `Guid`. Pass event type classes to limit the copy; with none, events of every type are copied. It resolves once the kernel accepts the job, not when the copy has finished. See [Copying events](/chronicle/events/copying/).
- `eventLog.compensate(sequenceNumber, event, options?)` appends a compensating event that offsets the event at `sequenceNumber`. The event goes to the event source, stream and subject of the compensated event, so `options` accepts only `correlationId`, `tags` and `occurred`. The event class must be declared with `@compensationFor(OriginalEvent)`; a rejected compensation, such as a missing compensated event or a compensation type that does not match, is reported in `result.errors`. See [Event compensation](/chronicle/events/compensation/).
- `eventLog.prepare(event)`, `eventLog.appendPrepared(eventSourceId, prepared, options?)` and `eventLog.verifyContent(sequenceNumber, prepared, eventSourceId?)` resolve a possible duplicate. When an idempotency constraint or concurrency check identifies an event that is already stored, compare its content with the content you attempted to append before treating the attempt as a duplicate; do not reserialize a deserialized event. Call `prepare` **before** the append: it serializes the event once and runs the [enrichment providers](#enriching-event-content-before-append) once, with an empty `eventSourceId` because no event source is known yet. `appendPrepared` is an unkeyed append (it has no idempotency key) and sends exactly that content; its tags are the event's static tags merged with `options.tags`, `options.subject` overrides the prepared subject, and correlation, causation and identity are resolved when you append. Append and verification both reuse the snapshot, even if the original object changes afterwards. A prepared event belongs to the sequence that prepared it; using it with another sequence throws `PreparedEventBelongsToAnotherSequence`. The snapshot holds plaintext content, so keep it only while you resolve the outcome. `verifyContent` compares in the kernel and returns a `ContentVerificationResult`:

  | Result | Meaning |
  | --- | --- |
  | `equal` | The stored event matches the attempted content. |
  | `different` | The event type differs, or the original content differs. |
  | `unavailable` | The kernel could not establish equality or difference. Never treat this as a duplicate. A kernel that does not implement verification also returns `unavailable`. |

  The in-process testing client does not support prepared events. See [Verifying a possible duplicate](/chronicle/events/appending/#verifying-a-possible-duplicate) for the exact kernel semantics.
- `eventLog.scheduleAppend(key, due, eventSourceId, event, options?)` makes Chronicle append an event when it is due. Chronicle stores the intent durably and appends the event itself, so you write no timer, poller or cron job, and nothing is lost when your application restarts. A schedule is stored intent, not a future event: nothing takes a sequence number or reaches an observer until the event is due. The key names the intent and is unique in the event sequence. Scheduling a pending key replaces it, scheduling the same content again returns `alreadyScheduled` and changes nothing, and a key whose earlier schedule ended starts a new revision. A rejected event (an unregistered type, content that does not satisfy its schema, or personal or protected data, which Chronicle would hold unprotected until it is due) is reported as `rejected` with its `errors`. `eventLog.cancelScheduledAppend(key)` cancels a pending schedule; a cancel and the delivery cannot both win, and a schedule that is being delivered or was delivered is not cancelled. `eventLog.getScheduledAppend(key)` and `eventLog.getScheduledAppends(query?)` read schedules (`pending`, `delivering`, `delivered`, `cancelled` or `failed`); a delivered one carries the sequence number the event got. These need Chronicle 19.244.0 or later and throw `ScheduledAppendsNotSupported`, sending nothing, against a kernel that does not advertise the capability. The in-process testing client does not support them.
- `eventLog.appendManyWithSchedules(events, schedules, options?)` appends events and schedules appends in one commit: the events and the schedules exist together or not at all. Use it where a command records a fact and the moment it ends, such as `TrialGranted` with a scheduled `TrialExpired`; as two calls they fail apart, because scheduling first leaves a schedule for a trial that never started when the append is refused, and appending first leaves a trial that never ends when the process dies in between. `schedules` are `{ key, due, eventSourceId, event }` objects, and the result has `events` (one `AppendResult` per event), `schedules` (one result per schedule, in order), `errors` and `isSuccess`. A refused event (a constraint, a concurrency check), a refused schedule or a key that is being delivered right now refuses the whole call: `errors` starts with `SchedulesRefused` or `SchedulesDelivering` (retry the latter) and nothing is appended or scheduled. A key can appear once in an append, and the append needs at least one event. It throws `ScheduledAppendsNotSupported`, sending nothing, against a kernel that does not also advertise `append-with-schedules` (Chronicle 19.245.0 or later); it never falls back to two calls. Named tags on the events and in `options.namedTags` are kept as with `appendMany`, and `options.namedTags`, like `options.tags`, also apply to the scheduled events. The in-process `EventScenario` does not support it.
- `eventLog.getForEventSourceIdAndEventTypes(eventSourceId, eventTypes, ...)` and `eventLog.getFromSequenceNumber(sequenceNumber, eventSourceId?, eventTypes?)` read appended events back, filtered by event source and/or event type. Use [Getting events](/chronicle/events/getting-events/) when you need the events themselves rather than a read model.
- `eventLog.getPage({ count, from?, until?, direction?, filter? }, options?)` reads 1–1000 events, forward by default. Both bounds are inclusive. Omit them to start at the beginning or, when reading backward, at the tail. `eventLog.getLatest(count, filter?, options?)` starts a backward page at the tail. Reuse the direction and filters and pass `next` as the inclusive `from` for the next page. A backward page returns a cursor of zero only if the event at zero matches the filters. Either call accepts an `AbortSignal` in `options.signal`.
- `eventLog.getMetadataAt(sequenceNumber)` returns metadata without event content, or `undefined` when the event is missing. Pass an iterable of up to 500 locators (counted before deduplication) for a `Map` keyed by `bigint`; missing events are not included. Authorize the read before using or sharing the result. Identity names resolve at read time and can differ from when the event occurred.
- `eventLog.getFromSequenceNumberWithErasedProperties(sequenceNumber, eventSourceId?, eventTypes?)` also returns `erasedProperties` on events for which Chronicle reports erased property paths. An absent list is not proof that no erasure happened. This read does not cover original content, revisions or other generations.
- Route arguments on `getForEventSourceIdAndEventTypes` and `getTailSequenceNumber` do not default to the legacy `Default` route. An omitted dimension does not narrow the read, so it also returns the events the kernel routed for an append with no route options. Pass the dimensions explicitly to scope a read to one stream; see [Preserve existing append routes](./migrate-append-routing.md).
- `eventLog.getNextSequenceNumber()` returns the sequence number the next append will receive (`EventSequenceNumber.first` when the sequence is empty).
- `eventLog.completeStream(eventStreamType, eventStreamId)` permanently closes a non-default stream; further appends to it are rejected with a `StreamClosed` constraint violation. Use `completeStream(scope, expectedTailSequenceNumber?)` to close a scope defined by event source ID, event source type, stream type, stream ID, or a combination. Omitted dimensions do not narrow the scope. The optional tail guard refuses completion with `CompleteStreamError.ExpectedTailMismatch` if the current tail differs. A guard of zero throws `RangeError` because the wire format cannot distinguish it from an omitted guard.
- `eventLog.isStreamCompleted(eventStreamType, eventStreamId)` or `isStreamCompleted(scope)` checks whether a stream or scope is completed. `eventLog.getClosedStreams(within?)` lists matching closures with their dimensions, origin, sequence number, and, when available, owner and timestamp. Scoped completion and both queries throw `ClosedStreamScopesNotSupported` when the kernel has not implemented them. Use a kernel-backed test for stream closure. See [Closing streams](/chronicle/closing-streams/).
- `eventLog.appendOperations` is a hot, multicast `AsyncIterable` of every append this event log instance makes, together with its result. [Observing appends](/chronicle/events/observing-appends/) describes this client-side observation; it is not observer completion.
- `appendResult.waitForCompletion(timeoutMs?)` waits for every observer affected by an accepted append to catch up or fail. Pass `{ timeoutMs?, signal? }` instead to cancel the underlying wait RPC when the caller aborts; either the signal or timeout cancels it. The timeout defaults to 5 seconds. Timeout, cancellation, and RPC failures reject the wait; observer failures are returned in its completion result. For an unsuccessful append it resolves immediately with `isSuccess: true` and no failed partitions, because there is nothing to wait for. That is why you must check the append's own `isSuccess` first. See [Failed Partitions](./failed-partitions.md).
- `appendMany(events: EventForEventSourceId[], options?)` sends every `options.concurrencyScopes` label, including labels that are not append targets. A target without an explicit entry uses the shared `concurrencyScope` option. The kernel requires at least one event per batch; a scope-only batch is rejected.
- For [optimistic concurrency](/chronicle/events/concurrency/), use `EventSequenceNumber.beforeFirst.value` as `sequenceNumber` when a scope must assert that no matching event exists. It is sent as the wire `ExpectsNoMatchingEvent` flag, not as a sequence number; `EventSequenceNumber.unset.value` means no expected revision. On a kernel that does not support the flag, the check is skipped, so verify server compatibility before relying on this for a first append.
