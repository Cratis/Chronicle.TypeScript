---
title: Auditing — causation
description: Add application-specific links to the causation chain the TypeScript client sends with every append, so you can trace why each event was written.
---

See [Correlation, identity, and causation](/chronicle/concepts/correlation-identity-causation/) for what causation means and why Chronicle tracks it. This page covers the TypeScript-specific API in depth. The causation chain is stored with every event and enables full audit-trail tracing.

## Concepts

| Type | Role |
|------|------|
| `CausationType` | A named string wrapper identifying the *kind* of operation that caused something. |
| `Causation` | A single node in the chain — a timestamp, a `CausationType`, and a property bag. |
| `ICausationManager` | Interface for reading and mutating the chain in the current call context. |
| `CausationManager` | Default `AsyncLocalStorage`-backed implementation. |

## `CausationType`

```typescript
import { CausationType } from '@cratis/chronicle';

// Built-in types
CausationType.root              // 'Root'     — the process-level root
CausationType.unknown           // 'Unknown'
CausationType.appendEvent       // 'TypeScriptClient.Append'
CausationType.appendManyEvents  // 'TypeScriptClient.AppendMany'

// Custom types
const myType = new CausationType('MyApp.CreateEmployee');
```

## `Causation`

```typescript
import { Causation, CausationType } from '@cratis/chronicle';

const entry = new Causation(
    new Date(),                                  // occurred
    new CausationType('MyApp.CreateEmployee'),   // type
    { employeeId: '123' }                        // properties (string→string map)
);

// Factory for a placeholder
const placeholder = Causation.unknown();
```

## Managing the causation chain

The module exports a singleton `causationManager` that uses Node.js [`AsyncLocalStorage`](https://nodejs.org/api/async_context.html#class-asynclocalstorage) so the chain is scoped automatically to the active async context.

### Reading the current chain

```typescript
import { causationManager } from '@cratis/chronicle';

const chain = causationManager.getCurrentChain();
// chain[0] is always the root causation
// chain[n] are additional entries added in this context
```

### Adding causation

Call `add()` before performing an operation to push a new entry onto the chain:

This excerpt assumes a `store`, an `eventSourceId`, and an `EmployeeHired` event type.

```typescript
import { causationManager, CausationType } from '@cratis/chronicle';

causationManager.add(
    new CausationType('MyApp.CreateEmployee'),
    { correlatedCommand: 'HireEmployee', tenantId: 'acme' }
);

// Now append an event — the event will carry this entry in its Causation chain
await store.eventLog.append(eventSourceId, new EmployeeHired('Jane', 'Doe'));
```

### Defining the process root

By default the root causation is a bare `CausationType.root` entry. Call `defineRoot()` once at start-up to attach application-specific properties:

```typescript
import { causationManager } from '@cratis/chronicle';

causationManager.defineRoot({
    application: 'hr-service',
    version: '2.1.0'
});
```

### Command-handler middleware example

```typescript
import { causationManager, CausationType } from '@cratis/chronicle';

async function handleCommand(commandName: string, handler: () => Promise<void>) {
    await causationManager.run(new CausationType(`MyApp.Command.${commandName}`), {}, handler);
}
```

`run(type, properties, callback)` restores the parent chain even when the callback awaits or throws. `run(callback)` isolates the existing chain without adding a link. Prefer these for concurrent or nested operations; `add()` changes the ambient chain of the current context and remains for legacy callers. Each append adds its own link only to that append's outgoing chain, so sibling appends do not inherit one another's links.

### Node HTTP request causation

Import `withRequestCausation` from `@cratis/chronicle` and invoke your handler inside it with `withRequestCausation(request, handler)`, where `request` is Node's `IncomingMessage`. Return or await the result and handle errors at your HTTP boundary. The helper works without an HTTP framework and keeps both causation and [namespace resolution](./connecting.md#resolve-namespaces-from-node-http-requests) local to the handler, including across awaits.

The causation type is `ASP.NET Request`, matching the .NET client. It records `route` (the request path), `method`, `host`, `protocol`, `scheme` from the socket, and `query` (including `?` when present). For .NET compatibility it records `origin` and `referer` only when an Origin header is present. It does not copy Authorization or Cookie headers; keep credentials out of URLs and the request metadata you choose to audit.

Node does not know your matched route. If your router exposes it, pass `routeTemplate` and `routeValues` in the optional third argument. Causation stores the template as `routeTemplate` and each route value as `route-value:<key>`. The `/.cratis` path segment and paths under it still establish request context but do not add a causation entry.

#### Limit the recorded request details

Causation properties stored with an event are not encrypted under a subject's key. Erasing a subject therefore does not remove personal data from URLs already stored in causation. If your URLs can contain personal data, set `causationRequestDetails` to `routeTemplateOnly` in the optional fourth argument:

```typescript
withRequestCausation(request, handler, { routeTemplate: '/orders/:id' }, { causationRequestDetails: 'routeTemplateOnly' });
```

| Value | Recorded properties |
| --- | --- |
| `all` (default) | All properties described above |
| `routeTemplateOnly` | `method`, and `routeTemplate` when you supply it |

Because Node does not know the matched route, you must supply the template yourself. Pass the pattern your router matched, never the actual path. Without a template, or when the template is not a string, `routeTemplateOnly` records only the method. The setting applies to each call, so use it for every handler that needs it.

## How causation flows into events

When you call `eventLog.append()` or `eventLog.appendMany()`, the Chronicle client automatically reads `causationManager.getCurrentChain()` and sends the full chain as the `Causation` field of the gRPC request. You do not need to pass it manually.
