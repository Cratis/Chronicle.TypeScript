```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

interface NamespaceClaimsContext {
    // Reads a verified tenant claim from the current authorized request.
    claimValue(claimType: string): string | undefined;
}

function createClaimsScopedClient(
    connectionString: string,
    context: NamespaceClaimsContext,
    claimType = 'tenant_id'
): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
        namespaceResolver: () => {
            const tenant = context.claimValue(claimType);
            if (!tenant?.trim()) throw new Error('No tenant claim is available for this operation');
            return tenant;
        }
    }));
}
```
