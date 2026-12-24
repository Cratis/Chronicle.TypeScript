```typescript
import { AppendOutcome, eventType, IEventLog } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ImportedItemAdded {
    @field(String) readonly sku: string;
    @field(Number) readonly quantity: number;

    constructor(sku: string = '', quantity: number = 0) {
        this.sku = sku;
        this.quantity = quantity;
    }
}

class CartImportService {
    constructor(private readonly eventLog: IEventLog) {}

    async import(cartId: string, items: ImportedItemAdded[], importId: string): Promise<boolean> {
        // One key for the batch. Chronicle derives a distinct key for each event from its position.
        const results = await this.eventLog.appendManyOnce(cartId, items, `import:${importId}`);

        if (results.some(result => result.hasIdempotencyConflicts)) {
            return false;
        }

        // The results hold one entry per event, in the order the events were given.
        return results.every(result => result.outcome === AppendOutcome.appended);
    }
}
```
