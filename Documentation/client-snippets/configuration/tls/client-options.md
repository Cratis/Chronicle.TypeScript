```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

function createTlsClient(certificatePath: string, certificatePassword: string): ChronicleClient {
    const connectionString = 'chronicle://localhost:35000?skipTlsValidation=false'
        + `&certificatePath=${encodeURIComponent(certificatePath)}`
        + `&certificatePassword=${encodeURIComponent(certificatePassword)}`;
    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString));
}
```
