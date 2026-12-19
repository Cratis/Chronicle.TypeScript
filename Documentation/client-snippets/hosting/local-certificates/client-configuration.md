```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

function createHostingLocalCertificateClient(pfxPassword: string, caPemPath: string): ChronicleClient {
    // Supply the PFX password from your secret store.
    const connectionString = 'chronicle://localhost:35000?validateTls=true' +
        '&certificatePath=./chronicle-dev.pfx' +
        `&certificatePassword=${encodeURIComponent(pfxPassword)}` +
        `&caCertificatePath=${encodeURIComponent(caPemPath)}`;

    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString));
}
```
