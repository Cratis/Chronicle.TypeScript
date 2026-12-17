```typescript
import { EventContext, eventStore, eventType, reactor } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
@eventStore('fulfillment-service')
class ExternalEventStoreShipmentDispatched {
    @field(String) readonly orderId: string;
    @field(String) readonly trackingNumber: string;

    constructor(orderId: string = '', trackingNumber: string = '') {
        this.orderId = orderId;
        this.trackingNumber = trackingNumber;
    }
}

@reactor()
class ExternalEventStoreFulfillmentReactor {
    async shipmentDispatched(_event: ExternalEventStoreShipmentDispatched, _context: EventContext): Promise<void> {}
}
```
