```typescript
import { ChronicleClient, ChronicleOptions, EventStoreNamespaceResolver } from '@cratis/chronicle';

function createClientWithCustomNamespaceResolver(
    connectionString: string,
    namespaceResolver: EventStoreNamespaceResolver
): ChronicleClient {
    // Pass the application's resolver in the client options instead of a host builder.
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, { namespaceResolver }));
}
```
