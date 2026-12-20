```typescript
import { ChronicleClient, ChronicleOptions, IEventStore } from '@cratis/chronicle';

// Pass the resolver explicitly when creating the host's Chronicle client.
function createHostedNamespaceClient(connectionString: string, context: NamespaceTenantContext): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
        namespaceResolver: tenantNamespaceResolver(context)
    }));
}

function openHostedTenantStore(client: ChronicleClient): Promise<IEventStore> {
    return client.getEventStore('my-store');
}
```
