---
title: Captures
description: Declare a Chronicle capture with the capture decorator, or manage captures from TypeScript, so the kernel pulls facts from an external source and appends them as events.
---

See [Captures](/chronicle/captures/) for what a capture is. A capture is described by a Capture Declaration Language (CDL) document. The kernel parses it, holds it and runs it, so the client's job is to get declarations to the kernel and report back what it made of them.

## Declare a capture in code

Decorate a class with `@capture` and the client saves the capture with the kernel on connect, and starts it, so the source is live as soon as the application is. Discovered captures are registered after the reactors and reducers, and before seeding.

```typescript
import { capture } from '@cratis/chronicle';

@capture('5d9c3a54-3e1e-4b8f-a0c8-1f6c2b9d7e10', `
    capture InvoiceCapture
      source api
        api InvoicingApi
        route /invoices
        poll 10m
      key id
      append InvoiceStatusChanged
        when status
        status = $.status
`)
class InvoiceCapture {}
```

The first argument is the GUID the capture is held under. Keep it stable: changing it creates a second capture. Pass `{ start: false }` as a third argument to have the capture saved but held, for an environment where the source is not reachable or where starting it is an operator's decision.

Registration is safe to repeat, and the client repeats it on every connect. A capture the kernel already holds with the same declaration is left alone, and started if it should run and is not. The kernel refuses to change a started capture, so one whose declaration changed is stopped, saved and started again. A declaration the kernel rejects is logged with its line and column, and does not stop the rest of the registration.

## Manage captures

`eventStore.captures` is the whole surface, for declarations that come from somewhere else, such as an editor or configuration, and for inspecting what is running:

```typescript
const problems = await eventStore.captures.validate(declaration);
const result = await eventStore.captures.register(captureId, declaration);
const events = await eventStore.captures.capturedEvents('InvoiceCapture', 20);
```

| Method | Does |
| --- | --- |
| `getAll()` | Every capture the store holds, running or not |
| `observeAll()` | The same, re-emitted on every change, as an async iterable |
| `register(id, declaration, { start })` | Makes the kernel hold the declaration and run it; safe to repeat |
| `save(id, declaration)` | Saves under an id, replacing what was there. Does not start it |
| `validate(declaration)` | Checks a declaration without saving anything |
| `start(id)` | Starts it appending |
| `stop(id)` | Stops it. It stays saved |
| `delete(id)` | Removes it entirely |
| `capturedEvents(name, maxEvents)` | The events the capture appended, most recent first |

A declaration is text, so the first thing that can go wrong is that the kernel cannot make sense of it. That is an ordinary outcome, so `save` and `register` resolve to a result whose `isSuccess` says whether it took and whose `messages` name a line and column. A call the kernel refuses outright rejects with `ChronicleCallFailed`.

Events a capture already appended are facts. Stopping or deleting the capture changes nothing about them.

:::caution[The engine runs a subset of the language]
The kernel's capturing engine reads `api` and `events` sources and runs root-level `append` rules. `map`, `nested` and `children` compile and validate, but are not applied at runtime.
:::
