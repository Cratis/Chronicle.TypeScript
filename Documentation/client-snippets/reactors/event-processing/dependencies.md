```typescript
import { EventContext, eventType, fromEvent, reactor, ReactorServices } from '@cratis/chronicle';

@eventType()
class EventProcessingOrderPlaced {
    total = 0;
}

@fromEvent(EventProcessingOrderPlaced)
class EventProcessingOrder {
    id = '';
    total = 0;
}

interface EventProcessingShippingService {
    schedule(order: EventProcessingOrder, price: number): Promise<void>;
}

interface EventProcessingPricingService {
    priceFor(order: EventProcessingOrder): number;
}

// Supply the application services via ChronicleOptions.artifactActivator.
@reactor()
class EventProcessingOrderProcessor {
    constructor(private readonly shipping: EventProcessingShippingService, private readonly pricing: EventProcessingPricingService) {}

    async eventProcessingOrderPlaced(_event: EventProcessingOrderPlaced, context: EventContext,
        services: ReactorServices): Promise<void> {
        const order = await services.readModels.findInstanceById(EventProcessingOrder, context.eventSourceId);
        if (!order) throw new Error('The order read model is not available yet');
        await this.shipping.schedule(order, this.pricing.priceFor(order));
    }
}
```
