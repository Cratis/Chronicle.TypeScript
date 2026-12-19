```typescript
import { ChronicleClient, ChronicleConnectionString, ChronicleOptions } from '@cratis/chronicle';

function createClientWithConnectionCredentials(clientId: string, clientSecret: string): ChronicleClient {
    // Set the host and port in the URL, then add credentials with the TypeScript API.
    const connectionString = new ChronicleConnectionString('chronicle://server.example.com:35000')
        .withCredentials(clientId, clientSecret);

    return new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString));
}
```
