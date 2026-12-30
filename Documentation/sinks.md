---
title: Sinks
description: Choose where the Chronicle TypeScript client stores the read models it registers, using defaultSinkTypeId and WellKnownSinks.
---

See [Sinks](/chronicle/sinks/) for what a sink is and the storage backends Chronicle ships with. By default the client uses **MongoDB**, so most applications never need to think about sinks at all. You only configure a sink type when you want your read models stored somewhere else — for example, a SQL database.

## Well-Known Sink Types

The `WellKnownSinks` constant exposes the sink types Chronicle ships with:

```typescript
import { WellKnownSinks } from '@cratis/chronicle';

WellKnownSinks.MongoDB;   // 'MongoDB' — the default
WellKnownSinks.SQL;       // 'SQL'
WellKnownSinks.InMemory;  // 'InMemory'
WellKnownSinks.None;      // 'None' — no sink
WellKnownSinks.Neo4j;     // 'Neo4j' — the default sink of graph projections
WellKnownSinks.InMemoryGraph; // 'InMemoryGraph' — a graph kept in the kernel's memory
WellKnownSinks.ExternalService; // 'ExternalService' — an HTTP or gRPC service is the storage
```

A sink type identifier is a string, so you can also pass the identifier of a custom sink registered in your Chronicle Kernel.

## Configuring the Default Sink Type

The default sink type is configured on `ChronicleOptions` through `defaultSinkTypeId`. The client uses this sink for active projections, reducers, and read models unless the target opts into event publication. A passive projection without a publication target is registered with `WellKnownSinks.None` instead.

When you don't set it, it defaults to `WellKnownSinks.MongoDB`.

To persist read models into SQL instead, pass `defaultSinkTypeId` when creating the options. The kernel must have SQL read-model storage configured; see [Sinks](/chronicle/sinks/).

```typescript
import { ChronicleClient, ChronicleOptions, WellKnownSinks } from '@cratis/chronicle';

const options = ChronicleOptions.fromConnectionString(
    'chronicle://localhost:35000',
    { defaultSinkTypeId: WellKnownSinks.SQL });

const client = new ChronicleClient(options);
```

The same option works with the development factory:

```typescript
import { ChronicleClient, ChronicleOptions, WellKnownSinks } from '@cratis/chronicle';

const options = ChronicleOptions.development({ defaultSinkTypeId: WellKnownSinks.SQL });
const client = new ChronicleClient(options);
```

## Event sequence sink: .NET parity

The `EventSequence` sink publishes the output of a projection or reducer as events. Like .NET v19.258.0, the TypeScript client rejects the event log as a destination and rejects outbox publication for a non-public event type. Use [`@publishTo`](./event-types.md#public-events-and-the-outbox) on the target event type to select the output sequence.

The default differs deliberately: .NET implicitly targets the outbox when the target is an event type. TypeScript requires `@publishTo` and preserves the existing sink when it is absent. Changing that default is reserved for a major release.

## External service sink

A read model or reducer can be stored in an external HTTP or gRPC service instead of in Chronicle. Declare it with `@externalServiceSink` on the read model type, naming a service registered with `allowWrites()` and its operations. The service is the storage, so `read` is required; omit `remove` to refuse removals; `replay` is optional and only narrows what the write operations allow: not stated, the state is replayable when every write operation the sink uses is idempotent; `'disallowed'` makes the observer non-replayable; `'allowed'` over a write that is not idempotent is refused when the read model is registered. Idempotency is declared on each operation, see [idempotent operation, idempotency key and replay policy](./external-services.md#idempotent-operation-idempotency-key-and-replay-policy).

```typescript
import { externalServiceSink } from '@cratis/chronicle';

@externalServiceSink('CustomersApi', {
    upsert: 'PutCustomer',
    remove: 'DeleteCustomer',
    read: 'GetCustomer'
})
class Customer {
    id = '';
    name = '';
}
```

See [External services](./external-services.md#write-to-a-service) for registering the service and its operations, and [External service sink](/chronicle/sinks/external-service/) for what happens on a write.

## Reading the Configured Sink Type

The configured value is available on the options as `defaultSinkTypeId`:

```typescript
console.log(client.options.defaultSinkTypeId); // 'SQL'
```

## Graph Projections

A property graph is not stored by the sink of document read models. [Graph projections](./graph-projections.md) use their own sink type, set with `defaultGraphSinkTypeId`. It defaults to `WellKnownSinks.Neo4j`, and `defaultSinkTypeId` does not apply to graphs.

```typescript
const options = ChronicleOptions.development({ defaultGraphSinkTypeId: WellKnownSinks.InMemoryGraph });
```
