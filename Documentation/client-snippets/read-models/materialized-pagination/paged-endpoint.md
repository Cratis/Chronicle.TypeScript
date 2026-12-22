```typescript
import { IEventStore } from '@cratis/chronicle';

// Call from the endpoint after parsing its query parameters as numbers.
function getMaterializedOrderPage(store: IEventStore, page = 0, pageSize = 20): Promise<MaterializedPaginationOrder[]> {
    const skip = page * pageSize;
    if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(pageSize) ||
        pageSize < 1 || pageSize > 100 || !Number.isSafeInteger(skip)) {
        throw new RangeError('Invalid page or page size');
    }
    return store.readModels.materialized.getInstances(MaterializedPaginationOrder, skip, pageSize);
}
```
