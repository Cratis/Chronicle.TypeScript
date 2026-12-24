```typescript
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

async function connectMinimalConsole(): Promise<void> {
    const client = new ChronicleClient(ChronicleOptions.development());
    try {
        const eventStore = await client.getEventStore('my-store');
        console.log(`Connected to event store: ${eventStore.name}`);
    } finally {
        client.dispose();
    }
}
```
