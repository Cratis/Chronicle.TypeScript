```typescript
import { EventContext, ReactorServices, eventType, handles, reactor } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType('append-collection-order-placed')
class AppendCollectionOrderPlaced {
    @field(String) readonly orderId: string;
    constructor(orderId: string) { this.orderId = orderId; }
}

@eventType('append-collection-shipment-scheduled')
class AppendCollectionShipmentScheduled {
    @field(String) readonly orderId: string;
    constructor(orderId: string) { this.orderId = orderId; }
}

@reactor('append-collection-shipment')
class AppendCollectionShipmentReactor {
    @handles(AppendCollectionOrderPlaced)
    async orderPlaced(event: AppendCollectionOrderPlaced, context: EventContext, services: ReactorServices) {
        await services.eventStore.eventLog.append(context.eventSourceId, new AppendCollectionShipmentScheduled(event.orderId));
    }
}
```
