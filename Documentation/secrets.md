---
title: Secrets
description: Store write-only secrets for a Chronicle event store from TypeScript, so external service operations can send credentials without putting them in a registration or an event.
---

A secret is a named value the Chronicle kernel presents to another system when it builds a request, such as the API key an [external service](external-services.md) operation sends. The client writes it; the kernel keeps it and reads it only when it builds a request. Nothing can read a value back.

`eventStore.secrets` is the whole surface:

```typescript
await eventStore.secrets.set('orders-api-key', apiKey);                  // the event store, all its namespaces
await eventStore.secrets.set('orders-api-key', tenantKey, 'namespace');  // this client's namespace; wins over the event store
await eventStore.secrets.set('shared-token', token, 'global');           // every event store; administrators only

for (const secret of await eventStore.secrets.list()) {
    console.log(`${secret.name} (${secret.scope})`);                     // names and scopes only
}

const existed = await eventStore.secrets.remove('orders-api-key', 'namespace');
```

| Member | Meaning |
| ------ | ------- |
| `set(name, value, scope?)` | Stores the secret, replacing the one with the same name and scope. The scope defaults to `'eventStore'`. |
| `remove(name, scope?)` | Removes it and returns whether it existed. |
| `list()` | The `name`, `scope`, `namespace` and `modified` of every secret the event store can see; never a value. |

A name is 1 to 200 letters, digits or `- _ . @ :`, and a value is at most 65,536 characters. The narrowest scope that holds a name wins: namespace, then event store, then global. A value is never repeated in an error message or a log line. A failing call throws `ChronicleCallFailed` with the kernel's message.

Name a secret from an HTTP operation with `withSecretHeader` and `withSecretValue`, see [Secrets operations use](external-services.md#secrets-operations-use). Operations are the only consumer; a credential registered with a service (`withBearerToken`, `withBasicAuth`, `withOAuth`) is not a secret in this sense and is [encrypted at rest](external-services.md#credentials-are-encrypted-at-rest) by the kernel.

`EventStoreForTesting` has no kernel, so its `secrets` throws `UnsupportedEventStoreOperation` like the other kernel-only surfaces. Where secrets are kept (the configured database, HashiCorp Vault or Azure Key Vault), authorization and rotation are the kernel's: see [Secrets](/chronicle/hosting/configuration/secrets/). Needs a Chronicle kernel with the secret store.
