```typescript
import { ChronicleClient, IEventStore } from '@cratis/chronicle';

async function openStoreWithEventTypeGenerationValidation(client: ChronicleClient): Promise<IEventStore> {
    // TypeScript requests strict generation validation automatically when it registers event types.
    return client.getEventStore('my-store');
}
```
