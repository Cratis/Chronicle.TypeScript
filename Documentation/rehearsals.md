---
title: Rehearsals and branches
description: Work in a Chronicle rehearsal or branch from TypeScript - register rehearsals, start, renew, merge and discard branches, run reactors in a branch and read the rehearsal or branch from the event context.
---

See [Rehearsals and branches](/chronicle/rehearsals/) for what a rehearsal and a branch are, how their events and read models are stored, and how merging works. This page shows the TypeScript client API, on `eventStore.branches`. It needs a Chronicle kernel with rehearsals and branches (19.239.0 or later); an older kernel does not have the service, so the calls fail.

`branches` is optional on `IEventStore` so that event stores written before rehearsals keep compiling. Every event store you get from `ChronicleClient.getEventStore` has it, which is why the examples write `store.branches!`.

## Register a rehearsal

A rehearsal is declared by the application, usually through Arc. Register it with its merge setting; merging into production is off unless you allow it:

```typescript
await eventStore.branches!.registerRehearsal('Staging', false);
```

A rehearsal name starts with a letter and holds at most 32 letters, digits and `-`. `Production` and `Main` are reserved, and names compare ignoring case. An invalid name rejects with `InvalidRehearsalName` before anything is sent to the kernel; `RehearsalName.isValid(name)` checks a name up front.

## Work in a rehearsal

`forRehearsal` returns the event store as seen from within the rehearsal. Appends go to the rehearsal, and read models read the rehearsal's own read models over production's:

```typescript
const staging = await eventStore.branches!.forRehearsal('Staging');
await staging.eventLog.append(orderId, new OrderPlaced());
const order = await staging.readModels.findInstanceById(Order, orderId);
```

The rehearsal's event store is addressed as the namespace `{namespace}~staging`, and the client registers your artifacts in it like in any other namespace. Every reactor runs in a rehearsal, on the rehearsal's own events: production's events reach the rehearsal's read models, never its reactors. The event context tells a reactor which rehearsal the event belongs to, so it can pick the rehearsal's configuration. The first append to a rehearsal that is not registered registers it with merging off.

## Start a branch

A branch is a copy of production, or of a rehearsal, started at runtime for long-running work such as a simulation. It has a name that says what kind of work it holds, an identifier you supply to get it back by, optional tags, and a lease. The lease is required and has no default: give the duration it lives without activity and the grace period it can still be renewed or merged in after it expires, both in milliseconds.

```typescript
const day = 24 * 60 * 60 * 1000;
const lease = new BranchLease(2 * day, 7 * day);
const branch = await eventStore.branches!.start('Simulation', simulationId, lease, { tags: ['what-if'] });
```

Pass `{ rehearsal: 'Staging' }` in the options to branch a rehearsal instead of production. A missing lease, or one whose duration or grace period is not positive, rejects with `InvalidBranchLease` before anything is sent.

`start` returns an `IBranch` handle that describes the branch: `name`, `id`, `origin` (`Main` or the rehearsal), `forkPoint`, `tags`, `lease`, `status`, `started`, `leaseExpires` and the `namespace` it is addressed as. A handle describes the branch as it was when you got it; `renew`, `merge` and `discard` return a new handle.

## Get a branch back and keep it alive

```typescript
const branch = await eventStore.branches!.get('Simulation', simulationId);
if (branch && [BranchStatus.Active, BranchStatus.Expiring, BranchStatus.Expired].includes(branch.status)) {
    await branch.renew();
}

const open = await eventStore.branches!.getOpen('Simulation');
```

`get` returns `undefined` when there is no such branch. `getOpen` returns the branches with the name that are active, expiring or expired. Appending to a branch renews its lease too; an expired branch is read-only until it is renewed.

## Work in a branch

`getEventStore` on the handle returns the event store as seen from within the branch:

```typescript
const simulation = await branch.getEventStore();
await simulation.eventLog.append(productId, Object.assign(new PriceChanged(), { price }));
```

A branch is for trying things out without effects, so no reactor runs in it unless it opts in for the name of the branch with `@runsInBranch`. Projections and reducers always run, so the branch's read models follow its events.

```typescript
@reactor()
@runsInBranch('Simulation')
class QuoteCalculator {
    async quoteRequested(event: QuoteRequested, context: EventContext): Promise<void> {
        // Runs in production, in rehearsals and in branches named Simulation.
    }
}
```

Apply `@runsInBranch` more than once to run in branches with different names.

## Merge or discard

```typescript
await branch.merge([3n, 5n]);
await eventStore.branches!.mergeRehearsal('Staging');
await otherBranch.discard();
```

Merging appends the events to the origin with a reference to the event each came from, and never changes what the origin already has. Pass the sequence numbers of the events in the branch's or rehearsal's event log to merge, or nothing to merge every event of every event sequence. The kernel rejects the merge as a whole when the origin changed an event source after the branch last saw it. Merging ends a branch and deletes a rehearsal; only a rehearsal registered with `allowMerge` can be merged, and its next use starts it again, fresh and empty.

## Preview discarding a rehearsal

Discarding a rehearsal is a preview only. From the production event store, pass `true` as the dry run to see what a discard would remove:

```typescript
const preview = await eventStore.branches!.discardRehearsal!('Staging', true);
console.log(preview.scopedNamespace, preview.eventStoreDatabase, preview.readModelContainers);
```

The preview returns the namespace the rehearsal is addressed as, the database that holds its events (`undefined` when the kernel reports none) and the read model containers it owns. It changes nothing: the rehearsal and its data stay registered and unchanged. The kernel refuses the preview when the rehearsal has open branches or running observers, among other cases; see [Rehearsals and branches](/chronicle/rehearsals/) for the full list.

A destructive discard is not available yet. Leaving out the dry run, or passing `false`, rejects with `RehearsalDiscardNotSupported` before anything is sent. A kernel older than 19.250.0 cannot preview a discard, and the call rejects with `RehearsalDiscardNotSupported` as well. `discardRehearsal` is optional on `IBranches` so that existing implementations keep compiling; the client's own implementation always has it.

## Tell where an event was appended

The event context carries the rehearsal and the branch an event was appended in. Both are `undefined` for production:

```typescript
function describe(context: EventContext): string {
    if (context.branch) return `branch ${context.branch.name.value}/${context.branch.id.value}`;
    if (context.rehearsal) return `rehearsal ${context.rehearsal.value}`;
    return 'production';
}
```

A branch of a rehearsal carries both.

## API

`eventStore.branches` exposes:

- `registerRehearsal(rehearsal, allowMerge?)`
- `start(name, id, lease, { rehearsal?, tags? }?)`
- `get(name, id)`
- `getOpen(name)`
- `forRehearsal(rehearsal)`
- `mergeRehearsal(rehearsal, events?)`
- `discardRehearsal(rehearsal, dryRun?)`, dry run only

An `IBranch` handle exposes `renew()`, `merge(events?)`, `discard()` and `getEventStore()`.
