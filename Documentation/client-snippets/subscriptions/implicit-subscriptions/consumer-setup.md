```typescript
// order-service/main.ts
import { ChronicleClient, ChronicleOptions } from '@cratis/chronicle';

async function runSubscriptionsImplicitConsumerSetup(): Promise<void> {
    const client = new ChronicleClient(ChronicleOptions.fromConnectionString('chronicle://localhost:35000'));

    // Just import the modules that declare the events from the other service.
    // Reactors, reducers and projections that observe those event types are
    // automatically routed to the inbox when the artifacts are registered.
    const eventStore = await client.getEventStore('order-service');
}
```
