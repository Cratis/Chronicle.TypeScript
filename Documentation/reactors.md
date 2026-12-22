---
title: Reactors
description: Find where reactors are documented, and learn how TypeScript reactors return side effects and handle replays so that outside work is not repeated.
sharedTopicBridge: true
---

Use a reactor when an event should trigger work, such as notifying a customer after an order is placed. Appending the event and running that work are separate steps: the append can succeed before the reactor handles it, and a failed delivery can be retried. Choose how to make external effects safe to repeat before deploying the handler.

Start with [TypeScript connection and artifact setup](/chronicle/clients/typescript/getting-started/), then register the event and reactor classes with the store. [Getting started with reactors](/chronicle/reactors/getting-started/) shows that setup in context. The focused handler example below assumes those artifacts are discovered; it is not a complete application. [Reactor event processing](/chronicle/reactors/event-processing/) explains how delivery and acknowledgment fit together. To handle many events in one call, see [Handling events in batches](/chronicle/reactors/batches/) and [pages and batch methods](#pages-and-batch-methods) below.

## TypeScript client notes

### Choosing the delivered generation

Compatibility delivery remains the default. With Chronicle kernel **19.41.0 or later**, choose `EventGenerationDelivery.Pinned` to receive each event in the generation your reactor subscribes to, including catch-up and replay. Register the required migration chain and downcasts before observation; pinning does not create a missing migration.

For a class reactor, append the optional third decorator argument: `@reactor('notifications', undefined, EventGenerationDelivery.Pinned)`. Existing one- and two-argument calls remain compatible. For either runtime builder style, call `.withEventGenerationDelivery(EventGenerationDelivery.Pinned)` before registration. This changes the delivery policy, not the subscribed event type's generation. For pinned observers, register one generation per event type and use explicit subscriptions rather than a multi-generation catch-all. See the [self-contained declaration and runtime registration examples](https://github.com/Cratis/Chronicle.TypeScript/blob/main/Documentation/client-snippets/reactors/pinned-generation.md).

The kernel supplies released, decrypted and migrated `Content`; the client does not substitute a `GenerationalContent` entry. See [original and delivered generations](./event-types.md#original-and-delivered-generations). `context.eventType.generation` identifies the delivered generation. `context.appendedGeneration?.value` identifies the original appended generation; it is `undefined` when unknown, including events written before the kernel recorded it. Do not infer it from the delivered generation. An event appended at generation 2 can therefore reach a generation-1 pinned handler with `eventType.generation.value === 1` and `appendedGeneration?.value === 2`.

Older kernels may ignore the policy and cannot guarantee pinned delivery. Upgrade the kernel before opting in; this client does not negotiate or emulate pinning. Graph and webhook observers are unchanged.

### Registering runtime callbacks

Use `store.reactors.define(id, builder => ...)` to create an immutable definition without starting observation. Register it with `await store.reactors.register(definition)`, or pass the ID and builder callback directly to `register`. IDs must be nonempty and unique across discovered and runtime reactors in that store and namespace.

The fluent builder supports `on(EventType, (event, context) => ...)` for typed callbacks and `subscribe((event, context) => ...)` for all **currently registered** event types. Catch-all subscriptions snapshot the known catalog when defined; they do not include types discovered later. Callbacks run in registration order within each category, typed callbacks before catch-all callbacks, and are awaited before event-processing acknowledgment. A rejected callback fails its partition using the normal observation-result path. Runtime callbacks return `void` or `Promise<void>`, not side-effect events, and are not created through the artifact activator.

For a delegate receiving `{ content, context }` and an `AbortSignal`, use `register(id, builder => builder.withEventType(EventType), async (event, signal) => ...)`. Both builder styles support `onEventSequence(id)` and `notReplayable()`; the defaults are the event log and replayable delivery. Event types must already be registered.

`await register(...)` means **local validation, ID reservation, and observation start**, matching the .NET client. It does not confirm kernel registration: the pinned protocol has no positive subscription-acceptance frame. To wait for readiness separately, use `await store.reactors.waitTillSubscribed(id, { timeout: 5000, signal })`. This polls observer information until `IsSubscribed`; it is not a causal acknowledgment of that particular registration call and may observe an existing subscription. Timeouts, cancellation, disposal, and query errors reject the readiness wait.

`await store.reactors.unregister(id)` means **local stop**: the definition loses reconnect eligibility, its retry timer is canceled, and its stream signal is aborted. Unknown IDs are harmless. Discovered reactors intentionally removed this way are not rediscovered by that collection. A new explicit registration can reuse the ID. Unregister does not wait for a kernel unsubscribe acknowledgment or an already-running callback, undo side effects, or delete persisted observer metadata. Callbacks should stop cooperatively on cancellation; later events and stale results cannot enter a replacement stream. Retained definitions reopen once on reconnect; disposed collections cannot start new runtime observations.

Compiled examples: [fluent registration](https://github.com/Cratis/Chronicle.TypeScript/blob/main/Documentation/client-snippets/reactors/registration/fluent.md), [delegate registration](https://github.com/Cratis/Chronicle.TypeScript/blob/main/Documentation/client-snippets/reactors/registration/delegate.md), and [readiness and removal](https://github.com/Cratis/Chronicle.TypeScript/blob/main/Documentation/client-snippets/reactors/registration/lifecycle.md).

### Managing a reactor

The reactors collection of the event store can report and act on a reactor through `getStateFor`, `replay`, `fastForward`, `retryFailedPartition` and `getFailedPartitionsFor`. Pass the reactor id or its decorated class; each call targets the store and namespace of the collection and the event sequence the reactor declares or was registered for, or the event log when the reactor is not known to this client. `replay` returns `started: false` when Chronicle did not start a job, for example for an unknown, once-only or non-replayable reactor, and `retryFailedPartition` returns the outcome Chronicle reports: `Started`, `PartitionNotFound`, `ObserverQuarantined`, `PartitionQuarantined`, or `Unknown` for a value this client does not recognize. `fastForward` moves the reactor to the tail of its event sequence without handling the events it skips; its `outcome` says whether it moved (`FastForwarded`, `AlreadyAtTail`, `Replaying`, `NotAvailable`, `Accepted`, or `Unknown`). A started replay job or a `Started` retry means Chronicle accepted the work, not that it finished, so observe progress with `getStateFor` and `getFailedPartitionsFor`. A rejection from Chronicle rejects the returned promise, and an undecorated class is rejected before any request is sent.

Compiled examples: [state and replay](https://github.com/Cratis/Chronicle.TypeScript/blob/main/Documentation/client-snippets/reactors/managing/state-and-replay.md) and [retrying a failed partition](https://github.com/Cratis/Chronicle.TypeScript/blob/main/Documentation/client-snippets/troubleshooting/retry-reactor-partition.md).

### Choosing a handler name

By default, Chronicle calls the method whose name is the camelCase name of a registered event class: `authorRegistered(event)` handles `AuthorRegistered`. That convention saves a method decorator when the name already says which event it handles. It still depends on the event being in the store's discovered catalog; TypeScript's parameter annotation alone cannot identify it at runtime.

If a name such as `notify` better describes the work, use `@handles(AuthorRegistered)` to make the event selection explicit:

```typescript
import { field } from '@cratis/fundamentals';
import { eventType, handles, reactor } from '@cratis/chronicle';

@eventType()
class AuthorRegistered {
    @field(String) name = '';
}

@reactor()
class AuthorReactor {
    @handles(AuthorRegistered)
    notify(event: AuthorRegistered): void {
        console.log(`Author registered: ${event.name}`);
    }
}
```

With these artifacts registered in your event store, an `AuthorRegistered` event calls `notify`. The decorator identifies the event constructor; TypeScript erases the parameter type at runtime. `@handles` supports legacy (`experimentalDecorators`) and standard TC39 decorators, and is also exported from `@cratis/chronicle/reactors` and `@cratis/chronicle/reducers`.

- An explicit event type replaces the method-name convention **for that method**, even if its name matches a different event class.
- Registration fails if the constructor passed to `@handles` is not a registered `@eventType`, or if two methods handle the same event type. That includes one explicit handler alongside a conventional handler. Keep one live handler per event; rename a conventional method only if it should be a helper.
- Undecorated methods that match no registered event class remain ordinary helpers. Chronicle cannot tell a misspelled handler from a helper; use `@handles` when you want an explicit declaration checked at registration.
- Use a public, string-named instance method, not a static method, private `#method`, accessor, symbol method, or function-valued field. Each method accepts one `@handles` declaration. Inherited handlers work. An override of a method carrying `@handles` must declare its own `@handles`, even when keeping the same event type. Otherwise registration fails with `Override '<method>' on '<Derived>' hides @handles(<EventType>) declared on '<Base>'; redecorate the override.` Chronicle validates methods carrying `@handles` when each instance is created, including instances returned by an activator and `ReactorScenario` instances. Binding the declared method in the constructor is supported; other own properties, including arrow-field overrides, are rejected. Use a method decorated with `@handles` for an override. Conventional and `@replay` handlers retain their existing instance-property behavior.
- `@onceOnly()` works with `@handles` in either decorator order. Without a replay-specific handler, the explicit handler runs during replay too unless marked once-only. For separate replay behavior, use `@replay(AuthorRegistered)` on another method; do not combine `@handles` and `@replay` on one method.

`ReactorScenario` from `@cratis/chronicle/testing` uses the same handler selection and rejects invalid prototype mappings before constructing the reactor. It also validates instance properties hiding `@handles` methods after construction, allowing methods bound with `Function.prototype.bind` in a constructor (including bound again in a subclass constructor). [Reducers](./reducers.md) also support `@handles`, without changing their handler arguments or returned state.

### Filtering by event source and stream type

To receive only events from a particular source or stream type, put `@eventSourceType('customer')` or `@eventStreamType('payments')` on the reactor class. Import both decorators from `@cratis/chronicle` or `@cratis/chronicle/events`; they support legacy and standard decorators. Derived reactors inherit these filters unless they declare their own value.

| Decorator | Default | Effect |
| --- | --- | --- |
| `@eventSourceType(value: string)` | `''` (unspecified) | Restricts delivery to the given source type; `''` removes that restriction. |
| `@eventStreamType(value: string)` | `'All'` | Restricts delivery to the given stream type; `'All'` removes that restriction. |

The kernel combines source type, stream type, and `@filterEventsByTag` restrictions with **AND**. Multiple filter tags match **any** of those tags. `@tag` labels the observer and does not restrict delivery. These decorators belong on observers and do not filter projections.

On a reactor, they also supply append metadata for **bare returned events**, matching .NET `[EventSourceType]` and `[EventStreamType]`: a non-empty source type sets the returned event's source type, and a non-empty declared stream type overrides the triggering stream type. Without a stream decorator, bare returns keep the triggering stream type; explicitly declaring `'All'` also supplies that value to returned events. Each returned `EventForEventSourceId` keeps its own metadata, including omitted or empty type values, rather than inheriting the reactor's types. Explicit calls to `services.eventStore.eventLog.append` do not inherit these decorators; set `sourceType` and `streamType` in append options to route those events.

`ReactorScenario` rejects non-default source or stream filters with `UnsupportedReactorOperation` rather than silently delivering unfiltered events. Use a kernel-backed specification for filtered delivery.

### Handler arguments and side effects

A handler receives the event and can also accept its context, services, and delivery metadata. Use the services from that delivery when reading state or explicitly appending another event, rather than reaching for a different store. If the handler returns events instead, [Returning side effects](/chronicle/reactors/side-effects/) explains how Chronicle dispatches them; returning an event and explicitly appending it are different routing choices.

The optional third argument, `ReactorServices`, gives the owning observation's `eventStore`, its `readModels` (`services.readModels === services.eventStore.readModels`), and a disconnect/shutdown `signal`. It is the consuming store and namespace, including for imported events, not an application-wide default or the upstream event's provenance. Existing one- and two-argument methods work unchanged; rest-parameter handlers now see this additional argument.

To append explicitly, await `services.eventStore.eventLog.append(context.eventSourceId, event)` and check `result.isSuccess`. Append violations and errors are reported in the result rather than thrown automatically; prevalidation or transport failures can still reject the call. Throw on an unsuccessful result so the observation is not acknowledged. To read state, use `services.readModels.findInstanceById(Model, context.eventSourceId)` and handle `null`. Read models are eventually consistent: a read may lag the triggering event or be absent, including during replay. There is no automatic historical snapshot at the event's sequence number. If a missing model prevents your side effect, throw rather than acknowledging lost work; make retries safe.

A reactor handler method can return a side effect instead of only observing: a single event, an array of events, a single `EventForEventSourceId` (to target an event source other than the one that triggered the reactor), an array of those, or a mix. The SDK writes the returned events to the event log in one atomic append once the handler completes — a bare event uses the triggering event's own event source id and stream id, and takes that event source id as its subject (not the triggering event's own subject), with source and stream types resolved as described above; an `EventForEventSourceId` entry keeps its own target. If the side-effect append fails, the reactor's partition is marked Failed, the same as if the handler itself had thrown.

When the decision to return events rests on a read model, read it with `services.eventStore.decisionReads.getDetached(Model, key)` and return `new EventsWithDecisionReads(events, [read])`. Chronicle appends the `EventForEventSourceId` entries in one request guarded by those reads, exactly as [`decisionReads.appendMany`](./read-models.md#decision-reads) does; the reactor's source and stream decorators are not applied. If a competing append passed a read's boundary, nothing is written and the partition is marked Failed; when the observer retries it, the reactor reads again and can decide differently. Returning an empty event list writes nothing. The constructor throws if no decision read is given. An ordinary read, including one wrapped with `DecisionRead.unprotected`, throws `UnprotectedDecisionRead`; a read from another store, namespace, event log or connection, or one made before the client reconnected, throws `DecisionReadTargetMismatch`. Either way the partition fails.

Like any decision read, the guard does not detect a later redaction or revision of history the read already folded (see the [limitation](./read-models.md#decision-reads)).

On a kernel that advertises `idempotent-appends`, all events appended by the event reactor's return handler are keyed. `EventsWithDecisionReads` are keyed only when the kernel also advertises `keyed-append-guards`, because kernels before 19.243 dropped decision guards on sources a keyed batch does not write. Without it, Chronicle warns once per reactor and appends those events unkeyed, so every guard is still validated but redelivery can write duplicates. The key uses `ReactorDelivery` and the zero-based position across the whole return list, even when it targets different event sources. A single event uses position zero. The TypeScript SDK uses the same derivation as the .NET client's default effect epoch. Keep the return order stable: if an append commits but its reply is lost, redelivery sends the same keys and treats the kernel's already-appended result as success. If the kernel lacks the capability, Chronicle warns once per reactor and appends unkeyed, so redelivery can write duplicates. A keyed append failure never falls back to an unkeyed append.

For application-owned return types, pass `reactorResultHandler` to `ChronicleOptions.fromConnectionString(connectionString, { reactorResultHandler })` (or `development({ reactorResultHandler })`). The callback receives the returned value, triggering `EventContext`, reactor class, event store name, and namespace. Return `true` only after handling the entire result; return `false` to let Chronicle append its recognized event returns. Throw on failure so the partition fails instead of acknowledging a lost side effect. The hook is installed before reactor observations begin. It does not provide a transaction across commands and events; handle mixed returns deliberately.

### Activating artifacts

The SDK normally calls the zero-argument constructor **once per observation stream** and reuses that instance across deliveries and replay notifications. Set `artifactActivator` on `ChronicleOptions.development({ artifactActivator })` (or `fromConnectionString`) to resolve constructor dependencies instead. With an activator, each delivered event batch gets one lease and one shared instance; replay lifecycle notifications get **separate** leases. No lease is made for a message without events or a replay transition. When every event in a batch is skipped, no event-batch lease is made (though a replay transition in that message still gets its separate notification lease). A reconnect creates a new observation, and its context identifies the exact store/namespace and signal for that generation.

```typescript
import { ArtifactDelivery, ArtifactKind, ChronicleOptions, type ClientArtifactsActivator } from '@cratis/chronicle';

const artifactActivator: ClientArtifactsActivator = async (type, context) => {
    // Resolve `type` through your container in a delivery-owned scope here.
    // This simple example works only for classes without constructor dependencies.
    const instance = new type();
    if (context.kind === ArtifactKind.Reactor && context.delivery === ArtifactDelivery.Events) {
        console.log(context.artifactId, context.eventStore.namespace.value, context.eventContext.sequenceNumber);
    }
    return { instance };
};
const options = ChronicleOptions.development({ artifactActivator });
```

The context contains `kind`, `artifactId`, `eventStore`, `readModels`, `eventSequenceId`, `partition`, and `signal`. Its `delivery` discriminant provides `eventContext` (the **first handled** event, not a promise that all events have the same context) or `replayState`. The activator may return `{ instance, run, complete, dispose }`: `run(callback, invocation)` optionally enters your scope for **each** handler invocation **and its returned side-effect dispatch**. The SDK always supplies `invocation`: for events, it has `delivery: ArtifactDelivery.Events`, the **current** `eventContext`, and `methodName`; for replay notifications it has `delivery: ArtifactDelivery.ReplayNotification` and `replayState`. Existing `run(callback)` implementations can ignore the second argument.

`complete()` is awaited once per created lease after processing (even when a handler fails), **before** the observation result is acknowledged. If it rejects, the partition fails with `ArtifactCompletionFailed`; any processing failure is also reported. A completion failure does not advance the batch's checkpoint or publish its tentative reducer state, but already performed external effects are not rolled back and may repeat on retry. Make them idempotent. `dispose()` still runs unconditionally after completion and is awaited once; its errors are logged, not treated as delivery failures. Only the lease is disposed by the SDK, not a container-owned instance separately. Without an activator, no new ambient metadata/execution boundary is installed. Keep batch-local mutable instance state out of cross-batch assumptions, and stop work cooperatively when `signal` aborts; arbitrary application promises cannot be forcibly canceled.

A `@reactor`/`@reducer`-decorated class instance can also optionally implement `ICanBeNotifiedWhenReplay` (`beginReplay`/`endReplay`) and/or `ICanBeNotifiedWhenPartitionReplayed` (`beginReplayPartition`/`endReplayPartition`, both given the partition) to be notified when a replay begins and ends, at the full-observer or per-partition granularity.

### Pages and batch methods

The client opts in to page delivery: the kernel sends events for many partitions in one message, on every path (live,
catch-up, replay and retry), and the client answers with one result per partition. Per-event handlers keep working
unchanged; the client calls them for each event, partition by partition, and a failure stops only that partition.

Decorate a method with `@observes(EventType)`, once per event type, to make it a **batch method**. It is called once per
page with an `EventBatch` of every event of those types, across partitions in sequence order, and a `BatchContext`
describing the page (`origin`, `partitions`, `eventCount`, first and last sequence numbers, `deadline`, `signal`,
`canDefer`). Event content is the JSON object per-event handlers receive; narrow it with `entry.is(EventType)` or
`batch.ofType(EventType)`. Each entry also carries its `ReactorDelivery`.

- Return normally and every partition in the batch succeeded. Throw and every partition in the batch fails at its
  first event in the batch.
- `batch.fail(partition | eventContext, error?)` fails one partition, from its first event in the batch or from that
  event. `batch.defer(partition | eventContext, retryAfterMilliseconds)` delivers it again later without failing it.
  A kernel that does not deliver pages cannot defer; the partition then fails with `DeferralNotSupportedByKernel`.
- Batch methods return nothing; a returned value fails the batch with `BatchMethodReturnedAValue`. Append through
  `services.eventStore.eventLog` or an injected event log instead.
- A reactor can mix batch and per-event methods, but each event type reaches exactly one method. Registration fails
  with `EventTypeObservedByMoreThanOneMethod` when a type is observed twice or also has a per-event handler, and with
  `InvalidBatchMethod` when a batch method also carries `@handles`, `@replay` or `@onceOnly`, or observes an
  unregistered event type. Order is kept per method, not across methods.
- `@batchSize({ maxEvents, maxBytes, maxDelayMilliseconds })` on the class declares the page bounds the kernel caps.

`ReactorScenario` delivers events to batch methods: the events of one `events(...)` call, or a page from `given.page`/`when.page`,
reach each batch method as one batch, alongside any per-event methods. Assert reported partitions with
`partitionOutcomes`, `shouldHaveFailed` and `shouldHaveDeferred`. Operations the scenario does not support, such as
`replay` and `redeliver`, still throw `UnsupportedReactorOperation`; use a kernel-backed specification for those.

## Replay policies

Reactors are replayable by default, so a handler that sends a notification needs an explicit replay policy. Put `@onceOnly()` on a handler to skip that handler for replayed events, or on the reactor class to register the entire reactor as non-replayable so the kernel does not replay it. The [OnceOnly guidance](/chronicle/reactors/once-only/) covers that choice; [Replay](/chronicle/reactors/replay/) explains when previously stored events are processed again. The following example separates live notification work from replay-specific work, not live delivery from every possible duplicate.

```typescript
import { eventType, reactor, onceOnly, replay } from '@cratis/chronicle';

@eventType()
class OrderPlaced {
    constructor(readonly orderId: string = '') {}
}

@reactor()
class OrderReactor {
    @onceOnly()
    async orderPlaced(event: OrderPlaced): Promise<void> {
        // Notify the customer on live delivery; never notify again during replay.
    }

    @replay()
    async replayOrderPlaced(event: OrderPlaced): Promise<void> {
        // Rebuild replay-specific state instead of running orderPlaced.
    }
}
```

**Upgrade caution:** Existing reactors now accept kernel replays, including explicit replays and automatic replays such as revision/redaction rewinds or definition-change replays when enabled. Mark side-effecting reactors with class-level `@onceOnly()` if none of their handlers should replay; use method-level `@onceOnly()` when only particular handlers have side effects. Review existing reactors before upgrading to avoid repeating notifications, external calls, or returned events.

`@replay()` uses the `replay<EventClassName>` method naming convention; `@replay(OrderPlaced)` also accepts an explicit event type when a different name is useful. A replay-only handler subscribes to its event type, but does not run during live delivery. Without a replay-specific handler, the ordinary event handler (camelCase or `@handles`) runs for replayed events unless that method has `@onceOnly()`. When both are present, **only** the replay handler runs during replay; method-level `@onceOnly()` on the ordinary handler does not prevent it. Both decorators support legacy and standard TypeScript decorator syntax.

These policies apply to the **per-event observation state** sent by the kernel, not the separate begin/end replay lifecycle notifications. A message with both a notification and events notifies first, then handles the events; a failed notification fails the partition instead. `@onceOnly()` excludes replay, **not duplicates or retries**. Explicit writes and returned appends are not automatically one transaction with the triggering delivery; make effects idempotent, including under concurrent retries. Replay is not an append sandbox: unguarded explicit or returned writes can happen again during replay.

## Start at the tail

A new reactor catches up from the very beginning of the event sequence, as ordinary observation, so one whose handlers have side effects acts on every historical event the moment it is deployed. `@onceOnly()` does not prevent that, because it only excludes replay. Put `@startAtTail()` on the reactor class and the first time Chronicle sees it, the reactor begins at the tail of the event sequence and observes only what is appended afterwards.

```typescript
import { reactor, startAtTail } from '@cratis/chronicle';

@reactor()
@startAtTail()
class SendWelcomeEmails {
    welcomeEmailRequested(event: WelcomeEmailRequested): void {
        // Runs for events appended after this reactor was first registered.
    }
}
```

The marker only affects the first registration. A reactor that already has a position keeps it, so it never skips events after a restart. Renaming the reactor or moving it changes its default id and makes it a new reactor, which starts at the tail again; give `@reactor()` an explicit id to keep the old position. An explicit replay still replays from the beginning. Both the Chronicle server and this client must support it: a server that predates it ignores the request and the reactor catches up from the beginning. The marker is not inherited by subclasses.

If an accepted append has not produced the expected effect, inspect the [observer's state](./observers.md) and [failed partitions](./failed-partitions.md) before resending the event. Use the [reactors overview](/chronicle/reactors/) for the broader delivery model; neither an append result nor `@onceOnly()` proves that an external effect happened exactly once.
