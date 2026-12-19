```typescript
import { EventContext, eventType, fromEvent, reactor, ReactorServices } from '@cratis/chronicle';

@eventType()
class ReactorOrderLineOrderPlaced {
    customerId = '';
}

@eventType()
class ReactorOrderLineAdded {
    orderId = '';
}

@fromEvent(ReactorOrderLineOrderPlaced)
class ReactorOrder {
    id = '';
    customerId = '';
}

@reactor()
class OrderLineProcessingReactor {
    async reactorOrderLineAdded(event: ReactorOrderLineAdded, _context: EventContext, services: ReactorServices): Promise<void> {
        // Read the order by its ID from the event, not the line's own event source ID.
        const order = await services.readModels.findInstanceById(ReactorOrder, event.orderId);
        if (!order) throw new Error('The order read model is not available yet');
        // Process the line using the order.
    }
}
```
