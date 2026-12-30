---
title: External services
description: Register HTTP, gRPC and database external services with the Chronicle kernel from TypeScript, so reactors and projections can reach systems outside Chronicle.
---

See [External Services](/chronicle/external-services/) for what an external service is. External services are usually configured in the Workbench, but the TypeScript client also exposes a programmatic API on `eventStore.externalServices`.

Start with the [TypeScript client setup](./getting-started.md). For programmatic registration, choose the HTTP recipe for an HTTP service or the PostgreSQL excerpt for a database service. These are separate recipes, not a sequential script.

The client uses the name as the service identifier. `register` rejects with the kernel's validation or exception messages when the kernel does not accept the definition.

## Register an HTTP service with bearer token authentication

The token comes from your own configuration; this example reads it from an environment variable.

```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

const token = process.env.CUSTOMERS_API_TOKEN!;
const client = new ChronicleClient(ChronicleOptions.development());
const eventStore = await client.getEventStore('MyStore');

await eventStore.externalServices.register('CustomersApi', builder => builder
    .http('https://api.example.com')
    .withBearerToken(token)
    .withHeader('X-Tenant', 'acme'));

client.dispose();
```

## Request OAuth scopes for an HTTP service

For OAuth authentication, replace the bearer-token configuration above with the following registration while the client is still alive. Read the authority and credentials from your configuration:

```typescript
await eventStore.externalServices.register('CustomersApi', builder => builder
    .http('https://api.example.com')
    .withOAuth(
        process.env.OAUTH_AUTHORITY!,
        process.env.OAUTH_CLIENT_ID!,
        process.env.OAUTH_CLIENT_SECRET!,
        'customers.read customers.write'
    )
    .withHeader('X-Tenant', 'acme'));
```

The optional fourth argument is a space-delimited string forwarded unchanged. Existing three-argument calls still work; an omitted or empty scope sends no scope value.

> [!WARNING]
> Chronicle kernels released before OAuth scope support ([Cratis/Chronicle#5139](https://github.com/Cratis/Chronicle/issues/5139)) ignore the scope: the registration succeeds, but tokens are requested without it. Upgrade the kernel before relying on a scope.

## Register a gRPC service

A gRPC service is registered like an HTTP one, with the same authorization and headers; the headers are sent as call metadata. A capture on it names the method to call as its route (`package.Service/Method`), and Chronicle reads it through the server's reflection, so **the server must have gRPC server reflection enabled**, unless you give the service a descriptor set. See [gRPC services](/chronicle/external-services/#grpc-services).

```typescript
await eventStore.externalServices.register('Spectrum', builder => builder
    .grpc('https://spectrum.example.com')
    .withBearerToken(token));
```

A server without reflection is described by a protobuf descriptor set, written with `protoc --descriptor_set_out=spectrum.desc --include_imports spectrum.proto`. The kernel builds the method from it and never asks the server for its types:

```typescript
await eventStore.externalServices.register('Spectrum', builder => builder
    .grpc('https://spectrum.example.com')
    .withGrpcDescriptorSetFile('spectrum.desc')
    .withBearerToken(token));
```

What the client registers is what the kernel reads with, so register again when the service changes (a client does on every connection). `withGrpcDescriptorSet(bytes)` takes the bytes and `withGrpcReflection()` goes back to the default. Descriptor sets need Chronicle 19.273.

A kernel without gRPC external services refuses the endpoint type.

## Write to a service

An external service is read-only by default, which is all a capture needs. A read model or reducer can also be stored in an HTTP or gRPC service, which makes the service the storage: nothing is materialized in Chronicle. The service allows that with `allowWrites()` and declares named operations with a role: *upsert* creates or replaces an instance, *remove* removes it and *read* reads it back, so previous state comes from the service. See [External Services](/chronicle/external-services/) and the [external service sink](/chronicle/sinks/external-service/) for the behaviour: idempotency keys, read-back and echo protection.

The HTTP and gRPC shapes are separate. An HTTP operation has a verb and a route relative to the base URL, with `{key}`, or a placeholder such as `{group}` for a part of a composite key, where the instance goes. By default the read model is the request body; `withoutBody()` sends none, and `withHeader` adds headers to that operation:

```typescript
await eventStore.externalServices.register('CustomersApi', builder => builder
    .http('https://api.example.com')
    .withBearerToken(token)
    .allowWrites()
    .httpPutUpsert('PutCustomer', '/customers/{key}')
    .httpDeleteRemove('DeleteCustomer', '/customers/{key}', operation => operation.withHeader('X-Reason', 'sync').withoutBody())
    .httpGetRead('GetCustomer', '/customers/{key}'));
```

A gRPC operation is a unary method as `package.Service/Method` and the request field that carries the key. An upsert can name the field that carries the read model; without one, the read model is the request message. A gRPC method has no verb to imply whether repeating it is safe, so every gRPC write states it, as `'idempotent'` or `'notIdempotent'`:

```typescript
await eventStore.externalServices.register('Customers', builder => builder
    .grpc('https://customers.example.com')
    .allowWrites()
    .grpcUpsert('Put', 'customers.Customers/Put', 'id', 'idempotent', 'customer')
    .grpcRemove('Delete', 'customers.Customers/Delete', 'id', 'idempotent')
    .grpcRead('Get', 'customers.Customers/Get', 'id'));
```

The older `grpcUpsert(name, method, keyField, bodyField?)` and `grpcRemove(name, method, keyField)` without a statement still work, are deprecated, and register the write with its idempotency unstated, which the kernel treats as not idempotent. A body field named exactly `idempotent` or `notIdempotent` cannot be passed through the older overload; state the idempotency to pass it.

Building fails, naming the service and operation, when an HTTP operation is declared on a gRPC service or the reverse, when an HTTP route has no `{key}` or other placeholder, or when a gRPC method is not `package.Service/Method`.

### Idempotent operation, idempotency key and replay policy

Three things are easy to mix up:

- **Idempotent operation** is a property of one write operation, stated by its author: repeating it leaves the same result, so a replay can go through it. An HTTP operation is idempotent by its verb (`GET`, `PUT`, `DELETE`, `HEAD`, `OPTIONS`) or not (`POST`, `PATCH`), as RFC 9110 defines it; `idempotent()` and `notIdempotent()` on the operation override the verb. A gRPC write has no verb, so it has no default and you state it.
- **Idempotency key** is the mechanism: the stable `Idempotency-Key` header (HTTP) or metadata (gRPC) Chronicle sends with every write, the same value when a write is sent again. Marking an operation idempotent says the service honors the key, or that the write is naturally repeatable; the key alone does not make an operation idempotent.
- **Replay policy** is the `replay` of the sink. It can only narrow what the operations allow. Not stated (or `'derived'`), the state can be replayed when every write operation the sink uses, including those of `then` services, is idempotent; otherwise the observer is not replayable. `'disallowed'` makes the observer non-replayable. `'allowed'` over a write that is not idempotent is refused when the read model is registered, with a message that names the operation and how to fix it: mark it idempotent if the service honors the key, or declare replay none.

Declare an HTTP operation with the typed method for its verb, which keeps the verb and its default in one decision: `httpPutUpsert`, `httpPostUpsert`, `httpPatchUpsert`, `httpDeleteRemove`, `httpPostRemove`, `httpGetRead` and `httpPostRead`. A read is always safe to repeat and carries no statement. The generic `httpUpsert`, `httpRemove` and `httpRead` with a verb keep working.

```typescript
await eventStore.externalServices.register('OrdersApi', builder => builder
    .http('https://orders.example.com')
    .allowWrites()
    // A POST is not idempotent by its verb; the service honors the Idempotency-Key header, so say so.
    .httpPostUpsert('CreateOrder', '/orders/{key}', operation => operation.idempotent())
    // A DELETE is idempotent by its verb; this service appends to an audit trail, so it is not.
    .httpDeleteRemove('CancelOrder', '/orders/{key}', operation => operation.notIdempotent())
    .httpGetRead('GetOrder', '/orders/{key}'));
```

Existing registrations that state nothing keep working: an operation with no statement is resolved by the kernel from its verb, and a gRPC one as not idempotent. What changes is the default of `replay`: it was `'allowed'`, and is now derived from the operations, so a read model stored through a `POST`, a `PATCH` or an unstated gRPC write is no longer replayable until you state the operation idempotent or `replay: 'disallowed'`. Needs a Chronicle kernel with per-operation idempotency; an earlier kernel ignores the statement and never refuses.

A resource addressed by several values uses a placeholder for each part of the composite key, in the path and in the query string: `/groups/{group}/members/{member}`. An operation can also shape its request and say where the instance is in the response:

```typescript
await eventStore.externalServices.register('Groups', builder => builder
    .http('https://api.example.com')
    .allowWrites()
    .httpPatchUpsert('PatchMember', '/groups/{group}/members/{member}', operation => operation
        .withPatchBody()
        .renameProperty('display_name', 'DisplayName')
        .omitProperty('Id')
        .withEnvironmentValue('password', 'MEMBER_PASSWORD'))
    .httpGetRead('ListMembers', '/groups/{group}/members', operation => operation
        .selectFromResponse('items')
        .matchResponse('id', '{member}')));
```

`withMergePatchBody()` sends a JSON Merge Patch and `withValue` adds a fixed value. A patch is computed from what differs between the state the service holds and the desired state, over the top level properties. `withEnvironmentValue` names an environment variable of the Chronicle server that the value is read from when the request is built, so a secret is neither stored in the registration nor recorded in an event.

Then name the service and operations on the read model with `@externalServiceSink`. A read model that has it is registered with the `ExternalService` sink. `read` is required; without `remove`, removals are refused; `replay` is optional and only narrows what the operations allow: not stated (or `'derived'`) it follows the operations, `'disallowed'` makes the observer non-replayable and `'allowed'` is refused over a write that is not idempotent:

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

The kernel refuses a read model whose service is not registered, and the client registers its read models as the event store opens, so the service must exist by then. Declare it in the options, and the client registers it first, on every connection and reconnection (registering again overwrites):

```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

const connectionString = process.env.CHRONICLE_CONNECTION_STRING!;
const token = process.env.CUSTOMERS_API_TOKEN!;
const client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
    externalServices: [{
        name: 'CustomersApi',
        configure: builder => builder
            .http('https://api.example.com')
            .withBearerToken(token)
            .allowWrites()
            .httpPutUpsert('PutCustomer', '/customers/{key}')
            .httpDeleteRemove('DeleteCustomer', '/customers/{key}')
            .httpGetRead('GetCustomer', '/customers/{key}')
    }]
}));
```

Registering with `eventStore.externalServices.register` after `getEventStore` is too late for a read model that is stored in the service.

To write the same state to more than one service in a declared order, name the further services in `then`. A removal goes the other way, the last service first, so a resource that depends on another is removed before the one it depends on. Every service needs a read operation and a service can be named only once:

```typescript
@externalServiceSink('Directory', {
    upsert: 'PutUser',
    read: 'GetUser',
    then: [{ service: 'Groups', upsert: 'PutMembership', read: 'GetMembership', remove: 'DeleteMembership' }]
})
class User {
    id = '';
}
```

The decorator works on the read model of a projection or a reducer. Registration is refused client-side when it is combined with `@publishTo` or on a passive read model, and by the kernel when the service does not allow writes, a named operation is missing, or the read model carries compliance metadata. Needs Chronicle 19.281.0 or later; earlier kernels refuse every read model stored in an external service when it is registered.

## Register a PostgreSQL database service

For the PostgreSQL alternative, reuse the `eventStore` setup above while its client is still alive, before `client.dispose()`. Supply `password` from your configuration.

```typescript
await eventStore.externalServices.register('CustomersDb', builder => builder
    .postgreSql('db.example.com', 'customers', 'postgres', password, 5432));
```

## API

`ChronicleOptions` takes `externalServices: { name, configure }[]`, registered before any artifact.

`eventStore.externalServices` exposes:

- `register(name, configure)`

The builder passed to `configure` exposes:

- `http(url)`
- `withBasicAuth(username, password)`
- `withBearerToken(token)`
- `withOAuth(authority, clientId, clientSecret, scope?)`
- `withHeader(key, value)`
- `msSql(host, database, username, password, port?)`
- `postgreSql(host, database, username, password, port?)`
- `withOption(key, value)`
- `grpc(url)`, `withGrpcDescriptorSet(bytes)`, `withGrpcDescriptorSetFile(path)`, `withGrpcReflection()`
- `allowWrites()`
- `httpPutUpsert(name, route, configure?)`, `httpPostUpsert`, `httpPatchUpsert`, `httpDeleteRemove`, `httpPostRemove`, `httpGetRead`, `httpPostRead`, or the generic `httpUpsert(name, method, route, configure?)`, `httpRemove(...)`, `httpRead(...)`; `configure` receives `idempotent()`, `notIdempotent()`, `withHeader(key, value)`, `withoutBody()`, `withPatchBody()`, `withMergePatchBody()`, `renameProperty(serviceName, readModelProperty)`, `omitProperty(readModelProperty)`, `withValue(serviceName, value)`, `withEnvironmentValue(serviceName, variable)`, `selectFromResponse(path)` and `matchResponse(property, valueOrPlaceholder)`
- `grpcUpsert(name, method, keyField, idempotency, bodyField?)`, `grpcRemove(name, method, keyField, idempotency)` with `idempotency` `'idempotent'` or `'notIdempotent'`, and `grpcRead(name, method, keyField)`; the overloads without `idempotency` are deprecated
