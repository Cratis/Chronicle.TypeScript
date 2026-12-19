```typescript
import { EventStoreNamespaceResolver } from '@cratis/chronicle';

interface NamespaceTenantContext {
    // Reads the authenticated tenant for the current execution, not a shared mutable tenant ID.
    currentTenantId(): string | undefined;
}

function tenantNamespaceResolver(context: NamespaceTenantContext): EventStoreNamespaceResolver {
    return () => {
        const tenant = context.currentTenantId();
        if (!tenant?.trim()) throw new Error('No tenant is available for this operation');
        return tenant;
    };
}
```
