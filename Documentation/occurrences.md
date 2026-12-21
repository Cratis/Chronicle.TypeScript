---
title: Occurrences
description: Look up and record occurrence effect receipts from TypeScript with eventStore.occurrences, so a retried effect returns its first durable outcome instead of running again.
---

See [Occurrences](/chronicle/occurrences/) for what an occurrence is, and [Effect receipts](/chronicle/occurrences/effect-receipts/) for how receipts make effects idempotent. Use `eventStore.occurrences` to look up and record effect receipts in the namespace the event store is bound to.

The TypeScript client covers effect receipts only. Recording occurrences, triggers and handlers, leases, lifecycle triggers, and receipts written atomically with appended events are not available yet.

## API

`eventStore.occurrences` exposes:

- `getEffectReceipt(key)` returns the first durable receipt of an effect, or `undefined` when none has been recorded. It never runs the effect.
- `recordEffectReceipt(key, outcome, response?)` records a `Refused` or `NoEvents` outcome with an optional JSON response. It returns the receipt that won and whether this attempt recorded it (`EffectReceiptStatus.recorded`) or another attempt already had (`EffectReceiptStatus.alreadyRecorded`). When another attempt won, its outcome and response are returned, not yours.

An `EffectKey` names an effect within an occurrence, such as `reserve-stock`, together with the lease (`occurrenceId` and `epoch`) that writes the receipt. `key.value` is the stable identity the kernel stores, the same one the .NET client derives. It does not change across delivery attempts or lease epochs, so you can pass it to an external endpoint that honors idempotency keys.

A receipt has the recorded `outcome` (`Appended`, `NoEvents` or `Refused`, told apart by `outcome.kind`), the `response`, the lease that wrote it (`writtenBy`) and `recordedAt`.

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

- Both methods throw `EffectReceiptsNotSupported`, without sending anything, when the kernel has not advertised the `effect-receipts` capability, including when the compatibility check is skipped. They also throw it when the kernel does not implement the call.
- An `Appended` outcome can only be recorded together with the events it appended. `recordEffectReceipt` refuses it with `EffectReceiptNotValid`.
- A blank occurrence or effect name, a lease for another occurrence, or a negative epoch throws `EffectReceiptNotValid` before anything is sent.
- The response is stored as plaintext JSON. Keep personal data and secrets out of it. A response over 64 KiB of UTF-8 JSON throws `EffectReceiptResponseTooLarge`, and a value `JSON.stringify` cannot serialize throws `EffectReceiptNotValid`. Nothing is sent in either case.
- A receipt the kernel returns for another effect, or with an unknown outcome or status, throws `EffectReceiptNotValid`.
