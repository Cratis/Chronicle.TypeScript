```typescript
import { EventContext, reactor } from '@cratis/chronicle';

@reactor()
class SubscriptionsImplicitFulfillmentReactor {
    async shipmentDispatched(event: SubscriptionsImplicitShipmentDispatched, _context: EventContext): Promise<void> {
        await this.handleFulfillment(event);
    }

    private async handleFulfillment(_event: SubscriptionsImplicitShipmentDispatched): Promise<void> {}
}

@reactor()
class SubscriptionsImplicitOrderingReactor {
    async orderPlaced(event: SubscriptionsImplicitOrderPlaced, _context: EventContext): Promise<void> {
        await this.handleOrder(event);
    }

    private async handleOrder(_event: SubscriptionsImplicitOrderPlaced): Promise<void> {}
}
```
