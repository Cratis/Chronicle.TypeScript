```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

function createCamelCasingDirectClient(connectionString: string): ChronicleClient {
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString, {
        // Declare camelCase fields on your types; this policy only names read model containers.
        readModelNamingPolicy: identifier => identifier.charAt(0).toLowerCase() + identifier.slice(1)
    }));
}
```
