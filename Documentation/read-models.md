---
title: Read models
description: Find where read models are documented, and learn how the TypeScript client discovers, identifies, queries and returns read models from projections.
sharedTopicBridge: true
---

To show an order's current state, query its read model rather than assembling the event history at every read. With a connected store and an already registered model, `store.readModels.findInstanceById(OrderSummary, key)` returns an `OrderSummary` or `null`. Use the key your projection or reducer assigns; do not assume it is always the event source ID. Check for `null` before reading the model's properties. [Getting a single read model](/chronicle/read-models/getting-single-instance/) explains the read-by-key task; use [collection reads](/chronicle/read-models/getting-collection-instances/) when you need more than one instance.

An accepted append can return before a projection or reducer has caught up, so an immediate read may be missing or out of date. Check `appendResult.isSuccess` first. In a script or test, you can then await `appendResult.waitForCompletion()` and inspect the returned result before reading. Observer failures are returned; timeout, cancellation, or RPC failures reject the wait. Neither outcome undoes the accepted append, so do not append the event again just because the wait did not complete successfully. A successful wait still does not guarantee a model for your chosen key. The [failed-partitions example](./failed-partitions.md#waiting-for-completion-instead-of-polling) separates these decisions. For service responses, choose an approach from the [eventual consistency guidance](/chronicle/projections/eventual-consistency/).

Existing code may use `store.readModels.getInstanceById(Model, key)`, whose `Promise<Model>` signature does not signal absence. An empty kernel document produces a prototype-only model without populated fields, while a JSON `null` document can produce a model with constructor defaults. Use `findInstanceById` when absence matters instead of testing the truthiness of that legacy result. Both methods accept an optional session ID as their third argument. For compliance-bearing reducer reads, both reject when PII release fails rather than returning an unreleased instance. Collection reads, snapshots, and watches also reject if compliance release fails.

Before either read, the model and the projection or reducer that builds it must be registered. [TypeScript client setup](./getting-started.md) covers connecting and artifact discovery, and the shared [read-model guidance](/chronicle/read-models/) covers the model lifecycle. The declaration below illustrates a model-bound mapping; it is not a complete append-to-read application and does not establish which keys your application produces.

Read models are discovered from `@projection('id', Model)`, `@reducer('id', sequenceId, Model)`, or an exported model with model-bound event mappings such as `@fromEvent(Event)` and `@setFrom(Event)`. The model type supplies the schema; its class name is the default Chronicle read-model identifier.

Use `@index()` on a read-model field to declare a single ascending, non-unique index. It works on models registered through projections, reducers, and model-bound mappings. The registration includes nested paths such as `lines.productId` when an indexed field belongs to a typed child collection; declare the element type with `@field(Array, { genericArguments: [Line] })`. The read-model key is indexed by the store already. The MongoDB sink creates indexes on registration, including when a container is rebuilt after replay; this does not add a general-purpose query API. See [Indexing read models](/chronicle/read-models/indexing/).

Queries fill every property the model declares from the stored read model. In this client, standard-decorated models whose mappings are only on properties register before construction if their classes are exported by discovered modules. With compiled JavaScript and no discovery patterns, add a class-level `@fromEvent(...)` or explicitly register the class before creating the event store; importing a property-only model alone is not enough. Legacy decorators still register property-only models on import. For unresolved standard mappings, store creation emits a diagnostic warning once per process with the mapped properties and event types grouped by class metadata; see [Artifact discovery](./getting-started.md#artifact-discovery) for registration options and how to enable diagnostic logging.

```typescript
import { field } from '@cratis/fundamentals';
import { eventType, fromEvent } from '@cratis/chronicle';

@eventType('order-placed')
class OrderPlaced {
    @field(Number) total!: number;
}

@fromEvent(OrderPlaced)
export class OrderSummary {
    @field(Number) total!: number;
}
```

## Publish events instead of storing read models

To publish a projection or reducer's output, make its target an event type and decorate that type with [`@publishTo`](./event-types.md#public-events-and-the-outbox). This selects the output sequence, not the sequence the projection or reducer reads. Targeting the outbox requires a public event; targeting the event log is rejected.

.NET uses the outbox by default when a projection or reducer targets an event type. TypeScript leaves the configured sink in place unless the target declares `@publishTo`. Changing that default is reserved for a major release.

## Decision reads

Use `store.decisionReads` to make a decision from a projection and guard an append against changes since the read. `admit(Model)` checks the local definition: it must be a single flat event-log projection keyed by event source ID, with a closed set of event types and a string or GUID key. `getDetached(Model, key)` checks the kernel definition and folds a fresh instance. A protected read can represent an absent model (`exists === false`). Ordinary reads, including those wrapped with `DecisionRead.unprotected`, cannot guard an append.

```typescript
const decisions = store.decisionReads!;
const account = await decisions.getDetached(Account, accountId);
if (account.exists) {
    const result = await decisions.appendMany(store.eventLog, [{ eventSourceId: accountId, event: withdrawal }], [account]);
    if (!result.isSuccess) {
        // Each conflict identifies the read model type and key to read again.
        return result.conflicts;
    }
}
```

Pass an empty event array to validate the guards without writing events. The guarded batch must target the same event store, namespace and event log as every read, reached through the same client connection. A read from another connection is refused with `DecisionReadTargetMismatch`, even when the store and namespace names match. So is a read made before the client reconnected, because the reconnect may have reached another server; read the model again. `concurrencyViolations` contains all violations from the kernel; `getConflicts(result, reads)` maps them to distinct model and key pairs. Detached reads do not enroll in a unit of work.

A reactor handler can return `new EventsWithDecisionReads(events, reads)` instead of calling `appendMany` itself. Chronicle appends those events with the same guard after the handler completes, and a stale guard fails the reactor's partition so the retried delivery reads again. See [Reactors](./reactors.md#handler-arguments-and-side-effects).

Inside an active unit of work, use `await store.decisionReads!.get(Model, key)` to fold and enroll the read. Commit validates the enrolled reads in the same batch as any buffered event-log appends, or validates the guards alone if there are no events. Do not supply an explicit concurrency scope for an enrolled key or stage appends to another sequence. If the guard is stale, `unitOfWork.isSuccess` is false and `unitOfWork.getDecisionConflicts?.()` identifies the models and keys to read again.

> **Limitation:** a decision-read guard detects later appends of the read model's event types for the guarded key. It does not detect a later redaction or revision of events the read already folded. Such a change does not by itself make the guard stale, so the decision can rest on history that has since changed. The guard cannot detect this until the client can send the kernel's mutation epoch with it.

## React to changes

Use [`@readModelReactor(Model)`](./read-model-reactors.md) for client-managed `added`, `modified`, and `removed` handlers. Registration awaits watcher readiness; each matching change gets its own activation lease. Returned events need explicit destinations, and per-change failures are reported without stopping subsequent changes. These consumers do not replay outage gaps or provide exactly-once delivery.

## Container names

A read model's container (the MongoDB collection, SQL table, or file the sink writes to) is named by its identifier by default, so `class User` is stored in `User`. To choose another name, pass `readModelNamingPolicy` to `ChronicleOptions`. The policy is called for every read model the client registers, whether it comes from a projection, a reducer, or a model-bound mapping. It receives the read model identifier and, when the client knows it, the read model class, and returns the container name. The class can be missing when the client has only the identifier.

```typescript
import { ChronicleOptions } from '@cratis/chronicle';

function createChronicleOptionsReadModelNamingPolicy(): ChronicleOptions {
    return ChronicleOptions.fromConnectionString('chronicle://localhost:35000', {
        // Name each read model's container (the MongoDB collection) after its lower-cased class name.
        // The policy gets the read model identifier and, when the client knows it, the read model class.
        readModelNamingPolicy: (identifier, readModelType) => (readModelType?.name ?? identifier).toLowerCase()
    });
}
```

The policy changes only the container name. The identifier and display name registered with the kernel stay as they are, and `.containerName(...)` on a declarative projection still sets the read model's identifier; the policy then names the container from that identifier. The .NET client differs: its `ContainerName(...)` keeps the read model's identifier and overrides only the container name, bypassing the naming policy. Nothing is applied unless you set the option.

Chronicle and the code that reads the collection must agree on the name. Arc's MongoDB integration reads collections through its own naming policy, which pluralizes the class name by default (`User` is read from `users`), so a projected read model needs a `readModelNamingPolicy` that returns the same name. Arc's policy is configured on Arc's side and is not shared with the Chronicle client; set both so they produce the same name.

For an existing model with a custom identifier, move the identifier to `static readonly readModelId = 'existing-id'` on the model before removing its deprecated `@readModel('existing-id')` decorator. The decorator remains supported for compatibility. Never change the identifier of a model with stored instances unless you plan a data migration. Two different model types with the same identifier fail registration rather than silently overwriting each other.

## Observe a collection

`store.readModels.observe(Model, filter?, { signal })` yields the whole materialized collection of a projection- or reducer-backed read model, first as it is and again after each change. The optional filter runs on the client, after protected values are released, so it only narrows what you receive:

```typescript
for await (const accounts of store.readModels.observe(Account, account => account.balance > 0)) {
    render(accounts);
}
```

Ending the loop, aborting the signal or disposing the client closes the stream. `observe` throws `ReadModelCannotBeObserved` for a passive read model, which has no materialized sink, and the unknown read model error for a type no projection, reducer or model-bound mapping produces, before it opens a stream. `ReactorScenario` throws `UnsupportedReactorOperation` when you call it.

## Watch readiness and lifetime

If you need to react to changes after the initial query, use a watch. Subscribe before making the append whose change you want to see: call `store.readModels.createWatcher(Model)` and await `watcher.subscribed`. Appending first can miss the change. The watcher starts immediately, even without iteration, and is an async iterable. Readiness only tells you that the subscription is established; it is not the observer-completion wait described above. See the [watching example](/chronicle/read-models/watching-read-models/) for readiness and cancellation together.

`store.readModels.watch(Model)` keeps its original `AsyncIterable<ReadModelChangeset<T>>` return type so existing `watch` implementations and mocks can still return plain async iterables or async generators. Its `for await` consumers still receive transport errors and can catch, refresh, and re-watch as before. The stream starts on the first `next()` and only pulls further changes as the consumer requests them. `watch()` has no client-side buffer or overflow limit, including before the subscription marker, and does not resume automatically. Use the new `IReadModels.createWatcher` method when you need readiness, callbacks, options, or disposal; custom `IReadModels` implementations can add that method without changing their existing `watch` method.

Each change keeps `namespace`, `key`, `readModel`, and `removed`, and adds:

- `changeType`: `ReadModelChangeType.Added`, `Modified`, or `Removed`. Unknown wire kinds map to `Modified`, as in the .NET client.
- `changeContext`: the event store, namespace, triggering `sequenceNumber` as a `bigint`, `correlationId`, and `occurred` as a `Date`. Correlation and occurrence are absent if the kernel omits them; empty or invalid occurrence timestamps are also absent. This is the metadata carried by the watch protocol, not a full `EventContext`: event type, source/stream routing, causation, and identity are not sent. In particular, the model key is not necessarily the event source ID.

Both `watch()` and `createWatcher()` yield these fields. They are optional in the TypeScript interface so existing application-created changesets remain valid. Connected watches populate them from kernel messages; the subscription acknowledgment is never yielded as a change. Check `removed` before reading model properties because a removal can carry an empty document. Kernel 19.26.2 supports projection watches, not server-side reducer watches.

Use one consumer per `createWatcher()` result. `createWatcher(Model, { signal })`, `watcher.dispose()`, an early `for await` exit, and disposing the client all cancel the underlying stream. Disposal is idempotent and completes pending iteration; if readiness is still pending, it rejects with the cancellation reason. By default, any stream error rejects iteration with the original error and rejects pending readiness; normal stream completion ends iteration. Deserialization/compliance failures and terminal client connection failures (such as an incompatible server or rejected credentials) also reject iteration and pending readiness. Terminal stream and connection failures preserve buffered changes: iteration delivers them in order before rejecting with the original error. Disposal and overflow discard buffered changes. Create a new watcher after a terminal watch failure; create a new client after correcting a terminal connection failure.

Resumption is opt-in: pass `createWatcher(Model, { resume: true })` or register at least one `onResubscribed` callback. Without either, transport errors still end iteration. With resumption enabled, a live watcher cancels its old stream when the client's connection lifecycle reports a disconnect. It keeps changes already received, including a conversion in progress, and delivers them in order before changes from the next connection. On reconnect it opens one new stream, continuing the same iterator. `watcher.subscribed` becomes a new pending promise at disconnect if its previous promise had resolved; an already pending promise instead waits for the next successful acknowledgment. Read the property again rather than caching the old promise: a resolved promise cannot become pending again. Transport stream failures (gRPC `CANCELLED`/1, `DEADLINE_EXCEEDED`/4, `INTERNAL`/13, or `UNAVAILABLE`/14) and stream completion also reset readiness without discarding received changes. If the lifecycle stays connected, the watcher retries after one second. Conversion and compliance failures remain terminal even when they carry a transport status.

Register an async refresh callback with `watcher.onResubscribed` before awaiting initial readiness to opt into resumption and handle gaps. The callback fires once after each subsequent subscription acknowledgment, not on the first subscription or on a disconnect. Use it to requery with `store.readModels.getInstances(Model)` and replace your displayed collection, including models removed during the outage. The returned function unregisters the callback; removing the last callback disables resumption for subsequent failures unless `resume: true` was passed. Disposal unregisters all callbacks. Callbacks run in registration order, and returned promises are awaited before the resumed stream reads further changes. Do not await watch iteration inside a callback. A thrown error or rejected callback promise fails iteration, so an unsuccessful refresh cannot go unnoticed. The [watching example](/chronicle/read-models/watching-read-models/) shows registration and cleanup.

Readiness is a subscription barrier, not a guarantee of uninterrupted connectivity or replay. Watches do not catch up changes missed during an outage. Buffered changes received before the outage are still delivered and may describe older state than your refreshed query; use them as invalidation signals to requery rather than overwriting refreshed state with their model payloads. Do not use watching as a durable event-processing mechanism. Only `createWatcher()` reads eagerly until the first subscription acknowledgment of each stream generation so data ahead of the marker cannot block readiness. After acknowledgment, the default pauses stream reads at 1,024 buffered changes until the consumer pulls: slow consumers get backpressure, not overflow failures. Before acknowledgment, exceeding 1,024 buffered changes fails iteration and pending readiness because pausing there could hide the marker indefinitely.

To request overflow failure instead of post-acknowledgment backpressure, pass `createWatcher(Model, { maxBuffered: 256 })`. `maxBuffered` must be a positive safe integer and sets the limit both before and after acknowledgment. Exceeding it fails explicitly rather than silently dropping changes. Refresh the model and create a new watcher after an overflow.

In `ReactorScenario`, `readModels.watch()` rejects with `UnsupportedReactorOperation` on the first iteration, not when called. `readModels.createWatcher()` throws the same error immediately on creation, before you can await readiness. `ReadModelScenario` does not expose watches. Use a kernel-backed spec to test subscription readiness and change metadata.
