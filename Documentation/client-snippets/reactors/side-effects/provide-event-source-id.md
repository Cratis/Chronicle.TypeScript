```typescript
import { EventForEventSourceId, handles, onceOnly, reactor } from '@cratis/chronicle';

@reactor()
class SideEffectsWarehouseSourceOverride {
    constructor(private readonly warehouseId: string) {}

    @onceOnly()
    @handles(SideEffectsBookReserved)
    bookReserved(event: SideEffectsBookReserved): EventForEventSourceId {
        // Set the destination on the returned event, using the warehouse ID supplied by the artifact activator.
        return {
            eventSourceId: this.warehouseId,
            event: new SideEffectsStockDecreased(event.isbn, 1)
        };
    }
}
```
