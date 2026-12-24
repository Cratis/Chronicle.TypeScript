---
title: Connect to Chronicle
description: Configure the TypeScript client's connection string, credentials, and TLS, and understand how it connects, reconnects, checks compatibility, and shuts down.
---

The [getting started guide](./getting-started.md) connects to a local development kernel with `ChronicleOptions.development()`. This page covers everything else: connecting to a real server, securing the connection, and knowing what the client does when the network or the kernel misbehaves.

## Connect with a connection string

```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

const options = ChronicleOptions.fromConnectionString(process.env.CHRONICLE_CONNECTION!);
const client = new ChronicleClient(options);
const store = await client.getEventStore('Library');
```

Keep the connection string, which carries credentials, in configuration or a secret store rather than in source code.

Creating a `ChronicleClient` does not connect. The first `getEventStore(...)` or `getEventStores()` call connects, and later calls reuse the connection.

## Inspect artifact registration

Read `store.registrationResult` for a snapshot of the latest artifact registration attempt. The SDK's `EventStore` always provides it; the member is optional on `IEventStore` so existing third-party and in-process stores remain compatible. An absent result means the implementation does not report registration, not that registration succeeded.

| State | Meaning |
| --- | --- |
| `not-run` | This store has not started artifact registration (`attemptId` is zero). |
| `in-progress` | Registration is running; pending projection declarations remain `not-run`. |
| `successful` | Artifact registration completed without throwing. Projection declarations received kernel acknowledgments. An empty projection list is valid. |
| `partially-failed` | Registration threw, but at least one projection declaration was accepted. |
| `failed` | Registration threw before any projection declaration was accepted. |

Each `projections` entry identifies a declared projection and is `not-run`, `successful` (with the actual kernel `response`), or `failed` (with the underlying `error`). The current contract returns an empty acknowledgment for a successful declaration; the SDK does not invent a richer response. `failures` lists the failed projection entries. The top-level `error` is the error thrown by artifact orchestration, including discovery or validation failures that happen before any declaration is sent.

```typescript
const store = await client.getEventStore('Library');
const report = store.registrationResult;
if (report) {
    console.log(report.attemptId, report.reason, report.state);
    for (const failure of report.failures) {
        console.log('Projection declaration failed:', failure.identifier);
        // Inspect failure.error in a controlled diagnostic context.
    }
}
```

Registration still throws the same errors, with the same retry delays and fail-fast projection ordering: projections after the first failure remain `not-run`. A first `getEventStore(...)` failure still rejects without returning a store. Retain an already acquired store to inspect later reconnect attempts. Other work already started in parallel can finish after a rejection; read the property again to see those updates. Returned snapshots do not change underneath the caller.

`attemptId` increases for every registration on that store, including reconnects; `reason` identifies why the client registered again. A new attempt replaces the previous outcomes and errors. Retain a snapshot yourself if you need history. Responses and errors are retained for explicit inspection, not sanitized for logging: do not indiscriminately serialize them to application logs.

This report describes **declaration acceptance, not observer liveness**. `observerLiveness` stays `unknown`: opening reactor or reducer streams does not acknowledge that the kernel accepted or started those observers. Use the observer-state APIs when you need running-state evidence.

## Connection string reference

```text
chronicle://[<client-id>:<client-secret>@]<host>[:<port>][,<host>[:<port>]...][/?<option>=<value>&...]
chronicle+srv://[<client-id>:<client-secret>@]<service-host>[/?<option>=<value>&...]
```

- The port defaults to `35000`. Write IPv6 addresses in brackets, such as `[::1]:35000`.
- URL-encode reserved characters in the client id, client secret, and option values.
- `chronicle+srv://` resolves the `_chronicle._tcp.<host>` DNS SRV records into a list of servers. It accepts exactly one host.

| Option | Default | Meaning |
| --- | --- | --- |
| `apiKey` | Not set | Authenticate with an API key instead of client credentials. |
| `disableTls` | `false` | `true` connects over plaintext gRPC and requests tokens over `http`. |
| `validateTls` | `false` | Set to `true` to validate the server certificate. An explicit `skipTlsValidation` overrides this option regardless of their order. |
| `skipTlsValidation` | `true` unless `validateTls=true` | Set to `false` to require validation or `true` to accept any server certificate. |
| `loadBalancer` | `least-connections` | How the client picks one server from several: `least-connections`, `round-robin`, or `random`. |
| `srvNameServer` | System resolver | IP address, with an optional port, of the DNS server used for `chronicle+srv://` lookups, such as `10.0.0.2:53`. A host name is rejected. |
| `auth` | Not set | `none` skips authentication altogether. It beats any credentials or API key in the connection string. |
| `certificatePath`, `certificatePassword` | Not set | A PKCS#12 (`.p12`/`.pfx`) file, or a PEM file with the certificate chain and private key, presented to the server for mutual TLS. `certificatePassword` unlocks either. |
| `caCertificatePath` | Not set | A PEM file with trusted certificate authorities, used in place of the default trust stores when validation is enabled. Does not enable validation by itself. |
| `skipCompatibilityCheck` | `false` | Skip the server compatibility check on connect. A known-safe client and kernel skew only; it hides contract incompatibilities. The kernel version stays unknown, so batches and commits combining named tags with registered event sources throw `NamedTagsWithRegisteredEventSourceNotSupported`. |
| `skipKeepAlive` | `false` | Skip the keep-alive connection, for short-lived processes. The client cannot host reactors or reducers. |

`ChronicleOptions.fromConnectionString(connectionString, options)` also accepts these options in its second argument:

| Option | Default | Meaning |
| --- | --- | --- |
| `discoveryPatterns` | None for compiled JavaScript; `**/*.ts` and `**/*.tsx` with exclusions when the program runs from TypeScript | Glob patterns for [artifact discovery](./getting-started.md#artifact-discovery). `[]` turns it off. |
| `defaultSinkTypeId` | `WellKnownSinks.MongoDB` | Where registered read models are stored; see [Sinks](./sinks.md). |
| `clientArtifactsProvider` | The shared default provider | Supplies the event types, projections, reducers, and reactors to register. |
| `namespaceResolver` | Not set; uses the `Default` namespace | Resolves a namespace when `getEventStore` omits it; see [Resolve namespaces from application context](#resolve-namespaces-from-application-context). |
| `reactorResultHandler` | Not set | Handles values that reactors return; see [Reactors](./reactors.md). |
| `telemetry` | Event source identifiers omitted | Per-client identifier privacy; see [Observability](./observability.md#privacy-options). |
| `logger` | `diag` compatibility adapter | Per-client structured diagnostic sink; see [Observability](./observability.md#application-diagnostics). |
| `defaultCallDeadline` | `60000` | Deadline in milliseconds for ordinary unary gRPC calls. Use `Infinity` to disable it. Streaming RPCs, caller-owned observer waits, bulk registration and other long-running kernel operations do not use this deadline. When a covered call expires, it throws `CallDeadlineExceeded` (exported from `@cratis/chronicle`) with its gRPC `method`, `deadline` in milliseconds and original error as `cause`. The outcome is unknown: an expired write may already have been applied, so do not resend it solely because it timed out. The SDK has no per-call deadline, and the gRPC runtime uses the shorter of this value and any deadline set lower down, so `defaultCallDeadline` is the upper bound for every covered call. Raise it, or use `Infinity`, when an operation legitimately needs longer. |
| `registrationMode` | `RegistrationMode.Inline` | Controls automatic store provisioning and [artifact registration](#short-lived-processes). |
| `connectTimeout` | `10000` | Milliseconds the client waits for the kernel to answer the [compatibility check](#client-and-kernel-compatibility) on each new connection. Must be a whole number from 1 to 4294967295. A timeout fails that connection attempt, which is retried; it never skips the check. It also limits how long a [first connection](#how-the-client-connects-and-recovers) retries a TLS setup that does not work. |
| `multiplexObservation` | `true` | Reactors and reducers share one bidirectional stream to the kernel instead of opening one each, when the kernel advertises `multiplexed-observation` in its [compatibility check](#client-and-kernel-compatibility) answer. Set `false` to open one stream per reactor and reducer. Against a kernel that does not advertise it, or with `skipCompatibilityCheck=true`, the client always opens one stream each. |
| `maxReceiveMessageSize` | `104857600` (100 MB) | Largest gRPC message, in bytes, the client accepts from the kernel. `null` leaves gRPC's own 4 MB default, which can refuse large read models. |
| `maxSendMessageSize` | `104857600` (100 MB) | Largest gRPC message, in bytes, the client sends to the kernel. `null` leaves gRPC's own default. |

`ChronicleOptions.development(options)` takes the same second argument. `ChronicleConnectionString` is exported from `@cratis/chronicle`, so you can build or inspect a connection string in code and pass it to `fromConnectionString`.

Spans always use the `cratis.chronicle.client.*` convention names. For upgrade actions, see [Telemetry naming cutoff](./observability.md#telemetry-naming-cutoff).

### Log a connection string safely

Use `connectionString.redacted` when logging a `ChronicleConnectionString`, or `ChronicleConnectionString.redact(text)` for raw text. Both preserve only a validated scheme, host or host list, and ports, and replace any rendered username and password with `REDACTED`. Any query string, path, fragment, or input that cannot be safely attributed returns the single word `REDACTED`; no option names or values are included. The static method does not throw on malformed input.

Do not log the original text or `connectionString.toString()`: both can contain credentials. The redacted form is for diagnostics, not for connecting.

## Resolve namespaces from application context

For a shared client serving several tenants, configure `namespaceResolver` in `ChronicleOptions.fromConnectionString(...)` or `ChronicleOptions.development(...)`. The exported `EventStoreNamespaceResolver` callback returns a `string`, an `EventStoreNamespaceName`, or a promise of either. Without a resolver, omitting the namespace still selects `EventStoreNamespaceName.default` (`Default`).

The application owns the context and tenant selection. This example uses Node.js `AsyncLocalStorage`; the client has no HTTP-framework or claims dependency. It requires a local development kernel:

```typescript
import { AsyncLocalStorage } from 'node:async_hooks';
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

const tenantContext = new AsyncLocalStorage<string>();
const client = new ChronicleClient(ChronicleOptions.development({
    namespaceResolver: () => {
        const tenant = tenantContext.getStore();
        if (!tenant) throw new Error('A tenant context is required');
        return tenant;
    }
}));

try {
    await tenantContext.run('tenant-a', async () => {
        const store = await client.getEventStore('orders');
        console.log(store.namespace.value); // tenant-a
    });
} finally {
    client.dispose();
}
```

Call `getEventStore` inside the application's tenant context. The client calls the resolver once for every retrieval that omits the namespace, including cache hits, and awaits it before looking up the store. The resolved namespace is part of the cache key: a resolved `tenant-a` and an explicit `getEventStore('orders', 'tenant-a')` share a store. An explicit namespace always wins and bypasses the callback.

Do not keep a mutable current tenant on the shared client or in a global variable. Concurrent callbacks run in their callers' contexts; the client does not retain a resolved namespace as its default. Obtain the store for the current request rather than sharing one tenant's store with other tenants. Throw when context is missing or invalid: a thrown error, rejected promise, empty or whitespace-only name, or invalid runtime result rejects `getEventStore` without falling back to `Default`.

### Resolve namespaces from Node HTTP requests

With a handler wrapped in [`withRequestCausation`](./auditing.md#node-http-request-causation), set `namespaceResolver` to one of these exports from `@cratis/chronicle`:

- `createHeaderNamespaceResolver()` reads the current `request.headers` value for `x-cratis-tenant-id` by default. Pass a custom header name as the argument; an invalid HTTP field name throws `TypeError` when you create the resolver. The resolver splits comma-separated or repeated values, trims them, and ignores blanks. Values are case-sensitive. One distinct namespace is accepted; multiple distinct values reject `getEventStore` with `TypeError`. No request or no nonblank value selects `Default`.
- `subdomainNamespaceResolver` reads the request's `Host` header, not forwarding headers. It strips the port and follows the .NET client's label-count rule: `North.region.example.com` selects `North`, and `example.com` selects `Default`. A missing request or malformed host also selects `Default`. This is not a public-suffix lookup: an IPv4 host such as `10.0.0.1` selects `10`, as in .NET.

Both resolvers select a namespace; they do not authorize a tenant. The tenant header is caller-controlled. Authenticate the caller and authorize the supplied namespace, or rewrite the header before resolution using a namespace authorized for that caller. Do not trust a client-supplied host as proof of access. Verify access even when resolution would select `Default`; if a tenant is required, reject requests without a usable tenant rather than relying on the fallback.

## Remove a namespace

`store.removeNamespace(namespace)` removes a namespace from the event store, together with its observers, their reminders and the data Chronicle stores for it. Stop every client that uses the namespace first. Removing a namespace that does not exist does nothing, and the kernel refuses to remove the default namespace.

To remove only the namespace you inspected, and not one recreated under the same name since, look up its binding first and pass the incarnation:

```typescript
import { NamespaceBindingStatus } from '@cratis/chronicle';

const binding = await store.lookupNamespaceBinding!('tenant-a');
if (binding.status === NamespaceBindingStatus.open) {
    await store.removeNamespace!('tenant-a', binding.incarnation);
}
```

`lookupNamespaceBinding` never creates or recreates a namespace. It returns the canonical name, the lifecycle status (`preparing`, `open`, `closing`, `removed` or `recoveryRequired`), the protocol version and, only while the namespace is open, its `incarnation`. A pinned removal succeeds when that incarnation is current or already removed, and refuses without changing anything when another incarnation is current. An empty incarnation throws `RangeError` before any call.

Both operations throw `NamespaceBindingsNotSupported` when the kernel cannot serve them safely: it does not implement the call, or it reports a protocol version, status or identity the client does not understand. A pinned removal on such a kernel never falls back to an unpinned one; nothing is removed. Both members are optional on `IEventStore` so custom implementations keep compiling; the built-in event store always provides them.

## Authenticate

The client supports two authentication methods. Use one per connection string.

- **Client credentials.** Put the client id and secret in the user-info part: `chronicle://my-service:<secret>@chronicle.example.com`. The client requests an OAuth access token from `/connect/token` on the server it connects to, using TLS unless `disableTls=true`, and sends it as a bearer token on every call.
- **API key.** Add `apiKey=<key>`. The client sends it as `api-key` metadata on every call.

When a connection string has both an API key and a client id and secret, the API key wins: the client sends the API key and ignores the client credentials. A client id without a secret fails, unless an API key is present, in which case the client id is ignored.

:::caution[No credentials means development credentials]
A connection string without credentials does not fail. The client falls back to the public development client id and secret, which work only against a development kernel. A server that rejects them fails the connection with `RejectedChronicleCredentials`; see [How the client connects and recovers](#how-the-client-connects-and-recovers).
:::

### Get tokens from an external authority

When the kernel trusts an external issuer, pass `authentication` to `ChronicleOptions.fromConnectionString`. Keep the external issuer's client id and secret in the connection string, loaded from your application's secret store. The SDK never sends its development credentials to an external issuer.

| Option | What it does |
| --- | --- |
| `authentication.authority` | Fetches `<authority>/.well-known/openid-configuration` and uses its `token_endpoint`. |
| `authentication.tokenEndpoint` | Sends the token request directly to this URL. Takes precedence over `authority` and skips discovery. |
| `authentication.scope` | Includes the supplied OAuth scope in the token request. Requires `authority` or `tokenEndpoint`. |

If neither URL is configured, the client still requests tokens from `/connect/token` on the selected Chronicle server. External OAuth settings are not connection-string parameters and do not change API-key authentication.

The authority and both explicit and discovered token endpoints must be absolute HTTPS URLs without user information. Discovery and token requests do not follow redirects. They always validate certificates using Node.js trust settings, even if the connection string sets `disableTls=true` or skips TLS validation for the kernel. The kernel's CA and client certificate settings do not apply to external requests.

## Secure the connection with TLS

The client uses TLS unless the connection string sets `disableTls=true`. Chronicle serves gRPC and its own token endpoint over TLS on one port.

:::danger[Validate server certificates on shared and production servers]
Set `validateTls=true` (or `skipTlsValidation=false`) when connecting to anything other than a local development kernel. The default still accepts the development image's self-signed certificate, but it also accepts any other server certificate. Without validation, someone who intercepts the connection can read credentials and events.
:::

If you set both options, `skipTlsValidation` takes precedence regardless of order. Remove `skipTlsValidation=true` from an existing connection string before opting in with `validateTls=true`.

Validation covers the gRPC channel, OAuth token requests to the Chronicle server, and load-balancer probes. When the server uses a private CA, add `caCertificatePath` alongside `validateTls=true`, for example:

```text
chronicle://chronicle.example.com:35000?validateTls=true&caCertificatePath=%2Fetc%2Fchronicle%2Fca.pem
```

With validation enabled, the server certificate must match the host name or IP address in the connection string and chain to a trusted authority. The PEM file replaces the default Node.js and gRPC trust stores. The client reads the file whenever the option is set, even if validation is skipped; a missing or unreadable file, or one without PEM certificates, fails connection setup.

When TLS validation is skipped for a non-loopback host, the client logs a warning through the configured [logger](./observability.md#application-diagnostics). It names the affected hosts and is logged once per connection, not on each call or reconnect. Loopback hosts (`localhost`, `127.0.0.0/8`, and `::1`) do not trigger the warning.

For mutual TLS, set `certificatePath` to a PKCS#12 file or to a PEM file that holds the certificate chain and the private key. The client presents the certificate on the gRPC channel, on token requests to the Chronicle server and on the load balancer's probes. A wrong `certificatePassword`, or a key that does not belong to the certificate, fails the connection setup.

Option names are matched without regard to case, boolean options accept only `true` and `false`, and a literal `+` in a value stays a plus. Percent-encode reserved characters in the user name and password; a connection string whose user information leaks a separator into the options is rejected.

Use `disableTls=true` only when something else protects the traffic, for example a service mesh that terminates TLS. Credentials and events then cross the network unencrypted between the client and that proxy.

## Connect to several servers

List several hosts, or use `chronicle+srv://`, to connect to a clustered deployment:

```text
chronicle://my-service:<secret>@chronicle-1.internal:35000,chronicle-2.internal:35000/?skipTlsValidation=false&loadBalancer=round-robin
```

The client talks to one server at a time. It resolves SRV records again and picks a server with the `loadBalancer` strategy on every connection and reconnection attempt, so it follows membership changes. With client credentials and no external token endpoint or authority, it requests tokens from the selected server too, so each server must serve `/connect/token`.

## How the client connects and recovers

When `getEventStore(...)` needs a connection, the client:

1. Resolves the servers and picks one.
2. Verifies that the kernel's gRPC contract is compatible with the client's contract package. See [Client and kernel compatibility](#client-and-kernel-compatibility).
3. Calls the kernel and registers a keep-alive.
4. Creates the event store if needed and registers its artifacts.

Two failures are permanent. When the kernel is incompatible, the client throws `IncompatibleChronicleServer`. When the token endpoint rejects the client credentials with an OAuth `invalid_client`, `unauthorized_client`, or `invalid_grant` error, or the kernel refuses an API key, and this repeats on three consecutive attempts, it throws `RejectedChronicleCredentials`. The repeats ride out a kernel that is still registering its clients at startup; other token-endpoint errors, such as a 403 from a proxy, keep retrying. In both cases it stops retrying and rejects every later call; fix the deployment or the connection string, then create a new client.

A TLS setup that does not work, such as a server certificate that is not trusted, has expired, or does not cover the host, is retried for `connectTimeout`, counted from the first such failure, when the client has never been connected. The call then rejects with `ChronicleTlsConnectionFailed`. Its message holds the Node.js error code, such as `CERT_HAS_EXPIRED`, and its `cause` is the error that ended the TLS connection. If another kind of failure comes in between, such as an unreachable kernel, the time starts again at the next TLS failure. An attempt whose TLS connection succeeds in time may finish. The client stays usable: a later call tries again. A client that has been connected before keeps retrying.

If one of the first three steps fails for any other reason, such as the kernel being unreachable, the client waits and tries again, indefinitely. The wait doubles from about one second up to 30 seconds, with random jitter so that many clients don't return at once. Until a connection succeeds or you dispose the client, `getEventStore(...)` neither resolves nor rejects. Once connected, a failure to register artifacts, such as a schema error, rejects `getEventStore(...)` straight away.

After connecting, the client checks the connection every five seconds and watches the kernel keep-alive. When either fails, it reconnects with the same backoff and registers the artifacts again for every event store it has handed out. A registration failure during that reconnect is logged, not thrown. Reactor and reducer observations restart after the reconnect. If `getEventStore(...)` or `getEventStores()` fails with a connection error, the client reconnects and retries the call once. Appends reject with the gRPC error; your code decides whether it is safe to retry.

When a unary read of a read model by key (without a session) or a list of instances returns `UNAVAILABLE`, the client retries the read up to four times. It waits at least as long as a valid `retry-after` trailer requests; without one it uses exponential backoff with jitter. It waits at most 10 seconds across all retries, and won't start a retry if the wait would reach the call's deadline. An unreachable server also returns `UNAVAILABLE`, so a read can now spend up to about 10 seconds waiting to retry before failing. If the client can't retry, it returns the last `UNAVAILABLE` error.

Each retry uses only the time remaining on the original deadline. Reads by key and unpaged lists of read model instances that previously had no default deadline remain without one. Other unary calls, such as snapshot reads, reject with the gRPC error and do not retry on `UNAVAILABLE`. Session reads, including decision reads that compute a model on read by folding events into a session, do not retry on `UNAVAILABLE`. Neither do observation streams.

When the kernel rejects a cached token as unauthenticated, for example after a key rotation, the client requests a new token and retries the call once. Observation streams are not retried within the call; they are observed again after a reconnect.

### Reactor and reducer streams

Each reactor and reducer keeps its own observation stream open to the kernel. A stream can end while the connection itself stays up: the kernel closes a cross-store stream instead of tailing it, or a busy or restarting kernel fails it. The client then opens that stream again, after a wait that depends on how the stream fared:

- After a stream that worked, it waits about two seconds. A stream has worked when it delivered events or stayed open for three minutes.
- While streams keep ending without working, the wait doubles each time, up to one minute.
- Every wait lands at random in the upper half of its current value, so many reactors and reducers whose streams ended together, for example during a kernel rollout, come back spread out instead of as one herd.

When a stream ends because the kernel no longer knows the client's connection, for example after the kernel restarted, opening the stream again cannot work. The client instead reconnects as a whole, as described above: it drops the session, connects with a new connection id, and registers every reactor and reducer again. If sessions keep being lost right after connecting, the client waits longer between these whole-client reconnects, growing with jitter, until a session stays up for 30 seconds.

These waits match the .NET client and are not configurable.

### Subscriptions to other event stores

When projections, reactors or reducers read events from another event store, the client subscribes the store to that source store and registers the subscription with the store's artifacts. The subscription is named after the source store, as in the .NET client, so every client of the store shares it.

How clients share it depends on the kernel:

- **Kernel 19.268.0 or newer** keeps what each client needs separately and forwards all of it. Services and replicas that need different event types never remove each other's, also when they register at the same time or when an older replica reconnects during a rolling deploy. This needs no configuration: `ChronicleOptions.programIdentifier` only makes it easier to see which service asked for what. The client does not need Read on the store.
- **Older kernels** replace a subscription with the same name. Each registration therefore first reads the store's subscriptions, which requires Read on the store, and sends the event types they already forward along with its own. Two services registering at the same time can still lose each other's event types until one of them registers again. The client also does this while a cluster is being upgraded and cannot keep them separately yet.

A client that skips the compatibility check (`skipCompatibilityCheck=true`) always registers subscriptions directly, as with an older kernel, even when the kernel is 19.268.0 or newer.

With either kernel, event types a service no longer needs keep being forwarded until the subscription is removed, because the client cannot tell whether another client needs them.

:::caution[Do not downgrade the kernel below 19.268.0]
Once a client has registered a subscription with kernel 19.268.0 or newer, older kernels cannot read what it recorded.
:::

Registration fails, and the client leaves the existing subscription as it is, in these cases:

- With an older kernel, the client may not read the store's subscriptions: `ImplicitSubscriptionCannotBeVerified`. Grant the client Read on the store.
- A subscription with that name reads another store: `ImplicitSubscriptionIdentifierInUse`.
- The subscription is constrained by named tags, source namespaces or pinned generation delivery, which the client cannot express: `ImplicitSubscriptionIsConstrained`.
- Kernel 19.268.0 or newer refuses for another reason, for example because the existing subscription lacks the configured audience filter: `ImplicitSubscriptionRefused`. Its `refusal` tells why.

A subscription without event types receives no events. When you call `subscriptions.subscribe` without naming event types, the client uses every event type it knows. If it knows none, for example because none are registered yet, it logs a warning and still registers the subscription, which then receives nothing or keeps the event types it was registered with before. Name the event types with `withEventType` to avoid this.

A subscription is added even when it does not listen to its event types yet; the kernel logs a warning instead of failing the registration. When you must know a subscription listens before you publish events it has to forward, wait for it:

```typescript
const readiness = await eventStore.subscriptions.waitUntilReady!('orders-from-fulfillment', 5_000);
if (readiness !== EventStoreSubscriptionReadiness.Ready) {
    // Wait again or retry later.
}
```

The timeout is in milliseconds, and the kernel caps it at its configured subscription readiness timeout. A timeout of zero answers `NotReady` without checking. The answer is `Ready`, `NotReady`, or `Unknown` when the kernel is older than 19.255.0 and cannot check; `Unknown` does not mean the subscription is ready. `waitUntilReady` is optional on `IEventStoreSubscriptions` so that existing implementations keep compiling; the client's own implementation always has it.

When a runtime projection registration fails, the client stops asking for its event types. Kernel 19.268.0 or newer then stops forwarding those nothing else asked for; if the client cannot reach the kernel to withdraw them, it logs a warning and they stay. With an older kernel they always stay on the subscription.

## Short-lived processes

For a CLI, script, or short-lived job, use `ChronicleOptions.forShortLivedProcess`:

```typescript
import { ChronicleClient, ChronicleOptions, RegistrationMode } from '@cratis/chronicle';

const client = new ChronicleClient(ChronicleOptions.forShortLivedProcess('chronicle://localhost:35000', {
    registrationMode: RegistrationMode.EventTypesOnly
}));
try {
    const store = await client.getEventStore('Library');
    // Append events or query the store.
} finally {
    client.dispose();
}
```

The preset skips keep-alive and the health watchdog, and omits automatic registration of client-hosted reactors, reducers, and read-model reactors even if they're discovered. It does not skip the [compatibility check](#client-and-kernel-compatibility). Appends, reads, and explicitly opened watch streams remain available. A watch you open can keep the process alive until cancelled or disposed.

Choose the registration mode with any options factory, or override it with the third argument to `getEventStore(name, namespace, mode)`:

| Mode | Automatic kernel registration |
| --- | --- |
| `Inline` (default) | Ensures the store exists and registers discovered artifacts. With the short-lived preset, only artifacts that don't require a client-hosted observer are registered. |
| `EventTypesOnly` | Ensures the store exists and registers event types only. Provision any other artifacts separately. |
| `AtDeployment` | Skips provisioning and artifact registration. The store and artifacts must already have been registered at deployment. |

All modes discover event types and event sources locally, so appends can use declared event sources even when the kernel registration happens separately.

Existing callers using `skipKeepAlive: true` or `skipKeepAlive=true` directly still get `ClientObserversRequireKeepAlive` for discovered reactors or reducers. The preset opts into omitting those observers instead. Direct registration of client-hosted reactors or reducers still requires keep-alive; host them on a separate client.

### Inspect store startup and evict handles

`client.getStartupStatus(name, namespace, mode?)` reads a local snapshot for the exact store, namespace, and registration mode. Use the resolved namespace, not a namespace that still needs to pass through the namespace resolver. The state is `NotStarted` for an unknown handle, then `Connecting`, `Registering`, `Completed` or `Failed`. The snapshot includes pending artifact kinds, the time of the latest confirmed projection interaction, and the age in milliseconds of the oldest in-flight projection RPC, if any. `Completed` describes the client's registration pass; it does not mean observers are caught up.

`client.evictEventStores()` forgets cached handles and their startup status. The next `getEventStore` creates a new handle. Eviction does not delete kernel data or close the shared connection, and previously returned handles are no longer registered automatically on reconnect.

## Connection diagnostics

Supply `ChronicleOptions.logger` to send structured diagnostics to your application logger. Records include error types, not exception messages or stacks; see the [logging contract](./observability.md#application-diagnostics).

Without a custom logger, the client uses its OpenTelemetry `diag` adapter; this default stays after the naming migration. It discards messages until you register a diagnostics logger. Existing configuration still works:

```typescript
import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';

diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);
```

Failed attempts appear as `@cratis/chronicle/ChronicleClient Connection attempt failed, retrying`, with the attempt number, delay, and `error.type`/`exception.type`. gRPC failures also include numeric `rpc.grpc.status_code`, for example `14` (`UNAVAILABLE`), `16` (`UNAUTHENTICATED`), or `4` (`DEADLINE_EXCEEDED`). When a token request fails, the client logs `Failed to obtain OAuth2 token; sending RPC without authorization` with the error type and sends the call without a token, which a kernel with authentication turned off accepts. Tokens, exception messages, and stacks are not included in diagnostics.

To fail fast at startup instead of waiting forever, bound the first call and dispose the client when the time runs out:

```typescript
let timer: NodeJS.Timeout | undefined;
const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Chronicle did not respond within 30 seconds')), 30_000);
});

try {
    const store = await Promise.race([client.getEventStore('Library'), timeout]);
    // Use the store.
} catch (error) {
    client.dispose();
    throw error;
} finally {
    clearTimeout(timer);
}
```

## Client and kernel compatibility

The TypeScript client and the Chronicle kernel have separate version numbers, and the client also depends on a `@cratis/chronicle.contracts` version. None of these numbers promises which kernel versions work.

Instead, the client sends its contract descriptor to the kernel on every new connection, and the kernel reports whether it can serve it. When the kernel reports an incompatibility, or does not implement the check, the client throws `IncompatibleChronicleServer`, does not retry, and rejects every later call. Deploy a compatible kernel and create a new client. The check fails closed: there is no programmatic option to skip it, and a timeout (see `connectTimeout`) retries the connection instead of skipping the check. The only bypass is the connection-string option `skipCompatibilityCheck=true`, meant for a known-safe client and kernel skew. With the check skipped, the kernel version is unknown: batches and commits combining non-empty named tags with registered event sources throw `NamedTagsWithRegisteredEventSourceNotSupported`, even on a newer kernel.

There is no published compatibility matrix. The kernel-backed specifications run against the `cratis/chronicle:19.274.2-development` image. Before you upgrade in production, test the client against the kernel version you run. [Preserve existing append routes](./migrate-append-routing.md) describes the upgrade that needs a kernel supporting kernel-owned append routing. The compatibility check does not reject an older or unrecognized kernel version when the contract is compatible. Batch appends and transaction commits combining non-empty named tags with registered event sources require kernel 19.37.4 or later. Those operations throw `NamedTagsWithRegisteredEventSourceNotSupported` before sending when the reported version is older, unknown, or unparseable, preventing older kernels from silently losing registered routing. Other batches and single appends are unaffected. Development suffixes such as `19.37.4-development` count as that release version. A locally built kernel must report its release version (for example `19.37.4`) to allow this combination; an unstamped build reporting `1.0.0` cannot use it.

`appendOnce` and `appendManyOnce` rely on the `idempotent-appends` capability advertised on the connection that will send the append, not a version string. If compatibility was skipped, the kernel does not advertise the capability, or the transport changes during the capability check or before dispatch, these methods throw `IdempotentAppendsNotSupported` without sending the append. They never fall back to an unkeyed call.

## Shut down

Create one `ChronicleClient` per process and share it. On shutdown, call `client.dispose()`. It stops the health checks and the keep-alive, ends reactor and reducer observations, and closes the channel. A disposed client rejects every later call with `ChronicleClient is disposed`, including a `getEventStore(...)` that is still waiting to connect.

Once it has disposed every client, the process can exit; the client leaves no open connections or timers behind.
