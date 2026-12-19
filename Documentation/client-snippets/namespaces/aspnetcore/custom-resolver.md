```typescript
import { EventStoreNamespaceName, EventStoreNamespaceResolver } from '@cratis/chronicle';

function createNamespaceResolverFromConfiguration(
    readConfiguration: (key: string) => string | undefined
): EventStoreNamespaceResolver {
    return () => readConfiguration('Tenant:Namespace') ?? EventStoreNamespaceName.default;
}
```
