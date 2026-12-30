---
title: Occurrences
description: Declare triggers, record and retry occurrences, inspect delivery state, and work with effect receipts from TypeScript.
---

See [Occurrences](/chronicle/occurrences/triggers-and-handlers/) for what an occurrence is, and [Effect receipts](/chronicle/occurrences/effect-receipts/) for how receipts make effects idempotent. Use `eventStore.occurrences` to record occurrences, read their delivery state and look up and record effect receipts in the namespace the event store is bound to.

The TypeScript client registers trigger schemas, records occurrences, and delivers claimed occurrences to discovered handlers. It also records lifecycle occurrences and can commit an effect receipt atomically with an append.

## Declaring triggers and handlers

Decorate a payload class with `@trigger(id)` and make its module available to artifact discovery. Inline registration sends the schemas to the kernel, including in short-lived processes. A registration refusal throws `TriggerNotValid` with the kernel's errors. For payload fields, use `@field` from `@cratis/fundamentals` with standard decorators, or the SDK's existing legacy schema metadata. Trigger payloads are plaintext; they must not contain secrets or personal data.

A handler declares its target with `@occurrenceHandler(Trigger)` and implements `IOccurrenceHandler<Trigger>`. The target must be a discovered trigger, and there can be at most one handler per trigger. Duplicate and blank trigger identities, and the reserved lifecycle identities `startup` and `shutdown`, are refused before registration. A discovered handler receives its occurrences once the event store registers its artifacts: one worker per trigger observes the kernel for wake signals, claims one occurrence at a time with a 60-second lease, runs the handler, then completes the occurrence, or fails it when the handler throws. Handlers deliver in the namespace the event store is bound to, except in a short-lived process, which registers triggers and delivers nothing.

While a handler runs the client renews the lease every 20 seconds and retries a renewal the kernel could not be reached for twice, one second apart. The `signal` of the handler's context aborts when the kernel refuses a renewal, when 55 seconds pass without a confirmed one (measured on a monotonic clock, five seconds before the 60-second lease expires), or when the connection is lost or fails for good; the client then neither completes nor fails the occurrence, and the kernel redelivers it after the lease expires, so handlers can run more than once for one occurrence. The headroom narrows the window but does not remove it: a stalled event loop, a paused process or a lease the kernel revokes remotely can still let a handler outlive its lease, so there is no absolute timing guarantee and handlers must be idempotent. After a reconnect the old workers stop before the new session claims, under a new worker identity and through the client of the new connection. A client that does not host observers (no keep-alive connection) is refused with `ClientObserversRequireKeepAlive`, and a kernel that does not advertise occurrences or a connection that lacks any delivery operation is refused with `OccurrencesNotSupported`, both before the first registration is sent, and only when the application has handlers. An application that declares triggers without handlers registers them as before and needs only the occurrences capability, as in the .NET client.

```typescript
import { field } from '@cratis/fundamentals';
import { IEventStore, IOccurrenceHandler, Occurrences, occurrenceHandler, trigger } from '@cratis/chronicle';

@trigger('order-placed')
class OrderPlaced {
    @field(String)
    readonly orderId: string;

    constructor(orderId: string) {
        this.orderId = orderId;
    }
}

@occurrenceHandler(OrderPlaced)
class OrderPlacedHandler implements IOccurrenceHandler<OrderPlaced> {
    handle(_order: OrderPlaced) { /* Runs once per delivery attempt; make it idempotent. */ }
}

async function recordOrderPlaced(store: IEventStore, orderId: string) {
    if (!(store.occurrences instanceof Occurrences)) return;
    return store.occurrences.record(new OrderPlaced(orderId), `order-placed:${orderId}`);
}
```

The SDK's `Occurrences` implementation supports `record(payload, idempotencyId)` for instances of trigger classes discovered for that store. `IOccurrences` keeps the three-argument signature so existing implementations do not have to add the typed overload. Use `record(id, payload, idempotencyId)` when the trigger was registered elsewhere or the store does not use inline discovery.

## Recording and reading occurrences

- `record(trigger, payload, idempotencyId)` records an occurrence of a registered trigger with a JSON payload. It returns the occurrence `id` and an `OccurrenceRecordStatus`: `recorded`, `alreadyRecorded` when the same identity and payload were recorded before, `occurrenceIdConflict` when the identity was used with another payload, or `occurrencePayloadInvalid` when the kernel refuses the trigger or payload. The call is sent once and never resent automatically, not even when the kernel rejects an expired token. In that case the token is refreshed and the call fails. Retrying it yourself with the same idempotency identity and payload is safe.
- `retryQuarantined(trigger, occurrenceId)` asks the kernel to return a quarantined occurrence to delivery. Pass a trigger identity or a discovered trigger class. The result is `true` if the kernel retried the occurrence, otherwise `false`. The kernel authorizes the operation and records the authenticated operator and time. On custom `IOccurrences` implementations the method is optional.
- `getOccurrence(id)` returns the delivery state of an occurrence, or `undefined` when there is none.
- `observeOccurrences(trigger, options?)` yields the occurrences of a trigger as a list. The kernel reads them about once a second and sends each read, even when nothing changed. A state that begins and ends between two reads is never seen, so treat each list as the current state, not as a log of transitions. Pass `options.limit` to keep only the newest completed, quarantined and skipped occurrences in each snapshot; pending and leased occurrences are always included. Stop observing by leaving the `for await` loop or aborting `options.signal`. Either closes the stream, and aborting ends iteration without an error.

An `OccurrenceSnapshot` has the `id`, `trigger`, `kind` (`OccurrenceKind`), parsed `payload`, `schemaRevision`, `recordedAt`, `due`, `state` (`OccurrenceState`: `pending`, `leased`, `completed`, `quarantined` or `skipped`), `attempts`, lease `epoch` and `leaseExpiry`, `lastError` and `nextAttempt`. It leaves out the worker that holds the lease, the operator who last retried the occurrence, and the occurrence's effect receipts. Use `getEffectReceipt` to read a receipt.

These operations are scoped to the event store's namespace. Lifecycle recording is a separate operation.

```typescript
import { IEventStore, OccurrenceRecordStatus, OccurrencesNotSupported, OccurrenceState } from '@cratis/chronicle';

async function placeOrder(store: IEventStore, orderId: string, signal: AbortSignal) {
    const occurrences = store.occurrences;
    if (!occurrences) throw new OccurrencesNotSupported();

    const { id, status } = await occurrences.record('order-placed', { orderId }, `order-placed:${orderId}`);
    if (status !== OccurrenceRecordStatus.recorded && status !== OccurrenceRecordStatus.alreadyRecorded) return;

    for await (const snapshots of occurrences.observeOccurrences('order-placed', { signal })) {
        if (snapshots.some(snapshot => snapshot.id === id && snapshot.state === OccurrenceState.completed)) return;
    }
}
```

## Lifecycle triggers

Use `@occurrenceHandler(Startup)` or `@occurrenceHandler(Shutdown)` to handle the built-in triggers. With inline registration, the SDK discovers these triggers from their handlers. It checks lifecycle support before registering artifacts and records startup after registration succeeds. Custom triggers cannot use the reserved identities `startup` and `shutdown`.

- With the default `activationScope: 'application'`, supply a nonblank `activationId` in `ChronicleOptions`. Use the same ID across replicas and reconnects for the same logical activation. Call `eventStore.occurrences.endActivation(activationId)` to record shutdown for that activation; it does not wait for handler completion. The method is optional on custom `IOccurrences` implementations.
- With `activationScope: 'perProcess'`, the SDK generates and reuses a process ID. Call and await `client.stopActivation(signal)` before disposing the client or its connection. It records shutdown and, if you host a shutdown handler, waits for the recorded occurrence to reach `completed`, `quarantined`, or `skipped`. It logs a warning with the state when shutdown is quarantined or skipped. Pass an abort signal to stop waiting if your host's shutdown deadline expires. `stopActivation` does nothing for application activations. `dispose()` does not record shutdown.
- The default `lifecycleScope: 'application'` records one lifecycle occurrence per kind, activation and event store. With `lifecycleScope: 'allNamespaces'`, each namespace returned by the kernel has its own occurrence. Holding multiple handles for the same event store does not duplicate lifecycle workers; ordinary trigger handlers still run in their own namespace.

Recording accepts the kernel's `recorded` and `alreadyRecorded` statuses, and reports other ingress statuses as `TriggerNotValid`. The SDK does not automatically resend lifecycle recording after a credential rejection.

## Effect receipts

`eventStore.occurrences` exposes:

- `getEffectReceipt(key)` returns the first durable receipt of an effect, or `undefined` when none has been recorded. It never runs the effect.
- `recordEffectReceipt(key, outcome, response?)` records a `Refused` or `NoEvents` outcome with an optional JSON response. It returns the receipt that won and whether this attempt recorded it (`EffectReceiptStatus.recorded`) or another attempt already had (`EffectReceiptStatus.alreadyRecorded`). When another attempt won, its outcome and response are returned, not yours. Like `record`, the call is sent once and is not resent when the kernel rejects an expired token, so `alreadyRecorded` always means another call recorded the receipt first.

An `EffectKey` names an effect within an occurrence, such as `reserve-stock`, together with the lease (`occurrenceId` and `epoch`) that writes the receipt. `key.value` is the stable identity the kernel stores, the same one the .NET client derives. It does not change across delivery attempts or lease epochs, so you can pass it to an external endpoint that honors idempotency keys.

A receipt has the recorded `outcome` (`Appended`, `NoEvents` or `Refused`, told apart by `outcome.kind`), the `response`, the lease that wrote it (`writtenBy`) and `recordedAt`. To record an `Appended` outcome, use [an effect receipt in a unit of work](./transactions.md#committing-with-an-effect-receipt).

`occurrences` is optional on `IEventStore`, so event store implementations written before it existed keep compiling. The built-in event store always provides it. `EventStoreForTesting` throws `UnsupportedEventStoreOperation`, because receipts are stored by the kernel.

## Example

```typescript
import { EffectKey, EffectReceiptsNotSupported, IEventStore, Refused } from '@cratis/chronicle';

async function refuseReservation(store: IEventStore, occurrence: string, epoch: bigint) {
    const occurrences = store.occurrences;
    if (!occurrences) throw new EffectReceiptsNotSupported();

    const key = new EffectKey(occurrence, 'reserve-stock', { occurrenceId: occurrence, epoch });
    const existing = await occurrences.getEffectReceipt(key);
    if (existing) return existing.outcome;

    const result = await occurrences.recordEffectReceipt(key, new Refused(['out of stock']), { retry: false });
    return result.receipt.outcome;
}
```

## Limits and failures

### Occurrences

- `record`, `getOccurrence`, `retryQuarantined` and iterating `observeOccurrences` throw `OccurrencesNotSupported`, without sending anything, when the kernel has not advertised the `occurrences` capability, including when the compatibility check is skipped. They also throw it when the kernel does not implement the call.
- `record` throws `TriggerNotValid`, before anything is sent, for a blank trigger or idempotency identity, for the `startup` and `shutdown` lifecycle triggers, and for a payload `JSON.stringify` cannot serialize, such as `undefined`, a circular object or a `BigInt`. Blank means empty or only the characters .NET counts as whitespace. The payload is stored as plaintext JSON. Keep personal data and secrets out of it.
- `observeOccurrences` throws `TriggerNotValid` for a blank trigger and `RangeError` for a limit that is not a non-negative 32-bit integer, before it returns. A limit of 0 means no limit.
- Aborting `options.signal` while the capability check is still pending ends iteration without an error and opens no stream. If the signal is already aborted, nothing is checked or opened.
- A reply without an occurrence identity, an unknown ingress status, an occurrence other than the one requested, a payload that is not JSON, an unknown kind or state, a missing recorded time, and a time that is not a valid timestamp throw `TriggerNotValid`. A failed observation result throws `ChronicleCallFailed` and closes the stream.

### Effect receipts

- Both methods throw `EffectReceiptsNotSupported`, without sending the receipt RPC, when the kernel has not advertised the `effect-receipts` capability, including when the compatibility check is skipped. Checking the capability may contact the kernel. They also throw it when the kernel does not implement the call.
- An `Appended` outcome can only be recorded together with the events it appended. `recordEffectReceipt` refuses it with `EffectReceiptNotValid`.
- A blank occurrence or effect name, a lease for another occurrence, or an epoch that is negative or does not fit in a signed 64-bit integer throws `EffectReceiptNotValid` before anything is sent. Blank means empty or only the characters .NET counts as whitespace, so a key is blank in TypeScript exactly when the .NET client treats it as blank.
- An outcome must be a `NoEvents` or `Refused` created with `new`. A plain object with the same shape does not compile, and is refused at runtime with `EffectReceiptNotValid`. So are refusal reasons that are not strings.
- The response is stored as plaintext JSON. Keep personal data and secrets out of it. A response over 64 KiB of UTF-8 JSON throws `EffectReceiptResponseTooLarge`, and a value `JSON.stringify` cannot serialize, such as a circular object or a `BigInt`, throws `EffectReceiptNotValid`. Nothing is sent in either case.
- A successful write reply without the recorded receipt throws `EffectReceiptMissing`, a subtype of `EffectReceiptNotValid`. A receipt for another effect, a receipt with a nonempty response that is not JSON, an appended outcome with a blank sequence ID, and an unknown outcome or status all throw `EffectReceiptNotValid`.

## Known gaps

- Synchronous `dispose()` does not record shutdown. The SDK does not provide an in-process test double for occurrence delivery.
- The three-argument `record` form relies on the kernel to refuse unregistered trigger identities with `occurrencePayloadInvalid`; the typed form refuses types that were not discovered for the store.
- The .NET client reads and observes occurrences only inside its delivery worker and its testing package. `getOccurrence` and `observeOccurrences` are TypeScript additions over the same kernel calls.
- The generated TypeScript decoder reads a missing first or last position as 0, which is a valid position. The TypeScript client accepts the decoded bounds; the .NET client rejects null bounds.
- The decoder cannot distinguish an absent response string from an empty one. TypeScript treats both as no response (`undefined`).
