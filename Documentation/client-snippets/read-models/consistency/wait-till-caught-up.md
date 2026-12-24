```typescript
import { IEventStore } from '@cratis/chronicle';

async function canReadForDecision(eventStore: IEventStore, projection: new () => object): Promise<boolean> {
    const result = await eventStore.projections.waitTillCaughtUp([projection]);
    return result.isCaughtUp;
}
```
