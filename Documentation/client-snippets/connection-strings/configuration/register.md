```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

async function runWithConfiguredChronicleConnection(): Promise<void> {
    // Read deployment configuration explicitly rather than binding it through a host.
    const connectionString = process.env.CHRONICLE_CONNECTION_STRING;
    if (!connectionString) {
        throw new Error('Set CHRONICLE_CONNECTION_STRING before starting the application.');
    }

    const client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString));
    try {
        const store = await client.getEventStore('my-store');
        console.log(`Connected to event store: ${store.name.value}`);
    } finally {
        client.dispose();
    }
}
```
