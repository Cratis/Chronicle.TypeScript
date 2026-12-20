```typescript
import { ChronicleClient, IEventStore } from '@cratis/chronicle';

async function openStoreWithStrictMigrationValidation(client: ChronicleClient): Promise<IEventStore> {
    // The TypeScript client requests strict validation whenever it registers event types.
    return client.getEventStore('author-catalog');
}
```
