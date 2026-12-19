```typescript
import { eventType, IEventStore } from '@cratis/chronicle';

@eventType()
class ExplicitProjectionStockReceived {
    sku = '';
    quantity = 0;
}

@eventType()
class ExplicitProjectionStockPicked {
    sku = '';
    quantity = 0;
}

class ExplicitProjectionWarehouseStock {
    sku = '';
    quantity = 0;
}

async function registerWarehouseStock(store: IEventStore, sku: string): Promise<ExplicitProjectionWarehouseStock | null> {
    await store.projections.registerFor(ExplicitProjectionWarehouseStock, projection => projection
        .from(ExplicitProjectionStockReceived, from => from.add(model => model.quantity).with(event => event.quantity))
        .from(ExplicitProjectionStockPicked, from => from.subtract(model => model.quantity).with(event => event.quantity)));

    return store.readModels.findInstanceById(ExplicitProjectionWarehouseStock, sku);
}
```
