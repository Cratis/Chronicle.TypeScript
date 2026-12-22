```typescript
import { ChronicleClient, ChronicleOptions, EventStoreNamespaceName } from '@cratis/chronicle';

function createClientWithDefaultNamespace(connectionString: string): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
        namespaceResolver: () => EventStoreNamespaceName.default
    }));
}
```
