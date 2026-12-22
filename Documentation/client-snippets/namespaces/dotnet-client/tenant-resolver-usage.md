```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

function createClientWithTenantResolver(connectionString: string, context: NamespaceTenantContext): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
        namespaceResolver: tenantNamespaceResolver(context)
    }));
}
```
