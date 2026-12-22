```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

// The Node.js worker supplies its shutdown promise instead of using a .NET BackgroundService.
async function runGetStartedBookWorker(connectionString: string, shutdown: Promise<void>): Promise<void> {
    const client = new ChronicleClient(ChronicleOptions.fromConnectionString(connectionString));
    try {
        const store = await client.getEventStore('Quickstart');
        const result = await store.eventLog.append(
            crypto.randomUUID(),
            new GetStartedBookAdded('The Pragmatic Programmer', '978-0135957059'));
        if (!result.isSuccess) {
            throw new Error('The startup book event was not appended.');
        }
        await shutdown;
    } finally {
        client.dispose();
    }
}
```
