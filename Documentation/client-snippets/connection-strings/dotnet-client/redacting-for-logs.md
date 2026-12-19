```typescript
import { ChronicleConnectionString } from '@cratis/chronicle';

function logRedactedChronicleConnection(connectionString: string): void {
    // Redact the raw string before logging, even if it is not valid configuration.
    console.info('Chronicle connection:', ChronicleConnectionString.redact(connectionString));
}
```
