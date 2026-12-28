```typescript
import { BatchContext, batchSize, EventBatch, eventType, observes, reducer } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class BatchStockReceived {
    @field(Number) readonly quantity: number;

    constructor(quantity: number = 0) {
        this.quantity = quantity;
    }
}

@eventType()
class BatchStockShipped {
    @field(Number) readonly quantity: number;

    constructor(quantity: number = 0) {
        this.quantity = quantity;
    }
}

class BatchStockLevel {
    @field(Number) quantity = 0;
}

// Pages carry at most 50 events and two event sources of a page are reduced at the same time.
@batchSize({ maxEvents: 50, maxConcurrency: 2 })
@reducer('batch-stock-level', undefined, BatchStockLevel)
class BatchStockLevelReducer {
    @observes(BatchStockReceived)
    @observes(BatchStockShipped)
    reduce(events: EventBatch, current: BatchStockLevel | undefined, _context: BatchContext): BatchStockLevel {
        return events.events.reduce((stock, entry) => {
            if (entry.is(BatchStockReceived)) return { quantity: stock.quantity + entry.event.quantity };
            if (entry.is(BatchStockShipped)) return { quantity: stock.quantity - entry.event.quantity };
            return stock;
        }, current ?? { quantity: 0 });
    }
}
```
