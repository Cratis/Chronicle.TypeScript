```typescript
import { IEventStore } from '@cratis/chronicle';

class SecretsSetAndRemove {
    constructor(private readonly store: IEventStore) {}

    async manageSecrets(apiKey: string, tenantApiKey: string, token: string): Promise<void> {
        const secrets = this.store.secrets!;

        // A secret of the event store: every namespace of it sees the secret.
        await secrets.set('orders-api-key', apiKey);

        // A secret of one namespace, the namespace of the event store the client uses, takes precedence over one of the event store.
        await secrets.set('orders-api-key', tenantApiKey, 'namespace');

        // A global secret is visible to every event store, so only an administrator can set it.
        await secrets.set('shared-webhook-token', token, 'global');

        // Only names and scopes come back; there is no way to read a value.
        for (const secret of await secrets.list()) {
            console.log(`${secret.name} (${secret.scope})`);
        }

        const removed = await secrets.remove('orders-api-key', 'namespace');
        console.log(removed);
    }
}
```
