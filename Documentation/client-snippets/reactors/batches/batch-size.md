```typescript
import { BatchContext, batchSize, EventBatch, eventType, observes, reactor } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ProductListed {
    @field(String) readonly name: string;

    constructor(name: string = '') {
        this.name = name;
    }
}

interface IProductSearch {
    index(names: readonly string[], signal: AbortSignal): Promise<void>;
}

// Pages carry at most 50 events or 1 MiB, whichever bound is reached first.
@batchSize({ maxEvents: 50, maxBytes: 1_048_576 })
@reactor('product-search-indexer')
class ProductSearchIndexer {
    constructor(private readonly search: IProductSearch) {}

    @observes(ProductListed)
    async index(batch: EventBatch, context: BatchContext): Promise<void> {
        await this.search.index(batch.ofType(ProductListed).map(entry => entry.event.name), context.signal);
    }
}
```
