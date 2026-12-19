```typescript
import { eventType, fromEvent, IEventStore } from '@cratis/chronicle';

@eventType()
class ExplicitProjectionSupplierOnboarded {
    name = '';
}

@fromEvent(ExplicitProjectionSupplierOnboarded)
class ExplicitProjectionSupplier {
    name = '';
}

async function registerSupplier(store: IEventStore): Promise<void> {
    await store.projections.registerModelBound(ExplicitProjectionSupplier);
}
```
