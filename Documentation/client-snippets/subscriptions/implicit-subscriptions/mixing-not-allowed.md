```typescript
import { EventContext, eventStore, eventType, reactor } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
@eventStore('ordering-service')
class SubscriptionsImplicitOrderPlaced {
    @field(String) readonly orderId: string;
    @field(Number) readonly amount: number;

    constructor(orderId: string = '', amount: number = 0) {
        this.orderId = orderId;
        this.amount = amount;
    }
}

// ❌ Registering this reactor throws MultipleEventStoresDefined
@reactor()
class SubscriptionsImplicitInvalidReactor {
    // SubscriptionsImplicitShipmentDispatched has @eventStore('fulfillment-service')
    async shipmentDispatched(_event: SubscriptionsImplicitShipmentDispatched, _context: EventContext): Promise<void> {}

    // SubscriptionsImplicitOrderPlaced has @eventStore('ordering-service')
    async orderPlaced(_event: SubscriptionsImplicitOrderPlaced, _context: EventContext): Promise<void> {}
}
```
