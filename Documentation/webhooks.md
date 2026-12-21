---
title: Webhooks
description: Register Chronicle webhooks from TypeScript, either in code or as decorated classes, so external systems are called when events are appended.
---

See [Webhooks](/chronicle/webhooks/) for what a webhook is. Use `eventStore.webhooks` to register webhook observers for event streams.

Start with the [TypeScript client setup](./getting-started.md). Choose one registration recipe for a webhook: make an explicit call, or declare an imported class for discovery.

Chronicle sends events to the target URL from the kernel, so the URL must be reachable from the kernel, not only from your application. Use `withBearerToken`, `withBasicAuth`, or `withOAuth` rather than an unauthenticated endpoint, and keep the secrets in configuration.

## Register a webhook programmatically

```typescript
import 'reflect-metadata';
import { ChronicleClient, ChronicleOptions, eventType } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class EmployeeHired {
    @field(String) firstName: string;
    @field(String) lastName: string;

    constructor(firstName: string, lastName: string) {
        this.firstName = firstName;
        this.lastName = lastName;
    }
}

const client = new ChronicleClient(ChronicleOptions.development());
const eventStore = await client.getEventStore('MyStore');

await eventStore.webhooks.register(
    'employee-audit',
    'https://example.internal/webhooks/employee-audit',
    builder => {
        builder
            .withEventType(EmployeeHired)
            .withHeader('x-source', 'chronicle')
            .withBearerToken('token-value');
    }
);

client.dispose();
```

## Request OAuth scopes

For a target that requires OAuth scopes, replace the bearer-token call in the registration above with `withOAuth(authority, clientId, clientSecret, scope?)`. Read the authority and credentials from your configuration:

```typescript
builder.withOAuth(
    process.env.OAUTH_AUTHORITY!,
    process.env.OAUTH_CLIENT_ID!,
    process.env.OAUTH_CLIENT_SECRET!,
    'employees.read employees.write'
).withHeader('x-source', 'chronicle');
```

The fourth argument is a space-delimited string forwarded unchanged. Omit it to keep the existing three-argument call; an omitted or empty scope sends no scope value. The builder remains chainable.

> [!WARNING]
> Chronicle kernels released before OAuth scope support ([Cratis/Chronicle#5139](https://github.com/Cratis/Chronicle/issues/5139)) ignore the scope: the registration succeeds, but tokens are requested without it. Upgrade the kernel before relying on a scope.

## Define discoverable webhooks with decorators

For discovery instead of an explicit registration call, declare a class with `@webhook(...)`:

- `@webhook(targetUrl)`
- `@webhook(id, targetUrl)`
- `@webhook(id, targetUrl, eventSequenceId)`

Import the modules that declare the webhook classes before creating the event store. On store creation, `getEventStore(...)` discovers and registers the classes supplied by the client's artifact provider with the store's other artifacts. Looking up a cached store does not rerun that creation path.

```typescript
import 'reflect-metadata';
import { IWebhook, IWebhookDefinitionBuilder, webhook } from '@cratis/chronicle';

@webhook('employee-webhook', 'https://example.internal/webhooks/employees')
class EmployeeWebhook implements IWebhook {
    define(builder: IWebhookDefinitionBuilder): void {
        builder
            .notReplayable()
            .withHeader('x-client', 'chronicle-ts');
    }
}
```

## Sign and verify deliveries

To authenticate requests at the receiver, add `builder.withSigning!(WebhookSigningMode.Ed25519)` to the registration callback or the discoverable class's `define` method. Import `WebhookSigningMode` from `@cratis/chronicle`. New webhooks are unsigned unless you opt in. Omitting the option leaves an existing webhook's signing setting unchanged; pass `WebhookSigningMode.None` to turn it off explicitly. Direct and discovered registration both reject signed definitions before writing them if the kernel does not support webhook signing. Confirm that the receiver rejects unsigned requests before relying on signing.

Load the event store's public keys over a trusted connection. Verify the original request bytes before parsing the payload; parsing and re-encoding JSON can change the bytes and invalidate its signature.

```typescript
import { IEventStore, WebhookSignatureVerifier, WebhookSigningHeaders } from '@cratis/chronicle';

async function loadWebhookVerifier(store: IEventStore): Promise<WebhookSignatureVerifier> {
    return new WebhookSignatureVerifier(await store.webhooks.getSigningKeys!());
}

function acceptsWebhook(
    verifier: WebhookSignatureVerifier,
    headers: Readonly<Record<string, string | undefined>>, // lower-case HTTP header names
    rawBody: Uint8Array
): boolean {
    return verifier.verify(
        headers[WebhookSigningHeaders.Id],
        headers[WebhookSigningHeaders.Timestamp],
        headers[WebhookSigningHeaders.Signature],
        rawBody
    ).isValid;
}
```

Reject the request when `acceptsWebhook` returns `false`. The verifier checks Ed25519 `v1a` signatures against the trusted keys and rejects timestamps more than five minutes in either direction from its clock. The `Cratis-Key-Id` header is advisory and does not determine which keys are trusted. Timestamp validation limits the replay window; the verifier does not deduplicate requests. Keep raw requests, signing keys and signatures out of logs.

### Rotate a signing key

With kernel administrator authorization, call `await eventStore.webhooks.rotateSigningKey!()`. Rotation is scoped to the event store and returns no key material. The old key overlaps with the new one for 24 hours by default. Pass the overlap in seconds (up to 30 days), or `0` to retire the old key immediately. During the overlap, Chronicle signs deliveries with both keys and the verifier accepts either usable key.

A verifier holds a snapshot. Refresh the public keys and replace the verifier before a planned overlap ends, and refresh on a schedule to pick up unscheduled rotations. If you retire a key immediately, refresh the receivers promptly: a cached snapshot that reported the old key as active cannot know it was retired.

## API

`eventStore.webhooks` exposes:

- `discover()`
- `registerDiscovered()`
- `register(webhookId, targetUrl, configure)`
- `getWebhooks()`
- `getSigningKeys()`
- `rotateSigningKey(overlapSeconds?)`
- `remove(webhookId)`
