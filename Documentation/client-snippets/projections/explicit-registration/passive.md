```typescript
import { eventType, IEventStore } from '@cratis/chronicle';

@eventType()
class ExplicitProjectionShipmentDispatched {
    carrier = '';
}

class ExplicitProjectionShipmentState {
    carrier = '';
}

async function registerAndReadShipment(store: IEventStore, shipmentId: string): Promise<ExplicitProjectionShipmentState | null> {
    await store.projections.registerFor(ExplicitProjectionShipmentState, projection => projection
        .passive()
        .from(ExplicitProjectionShipmentDispatched), 'shipment-state');

    // A passive projection computes the instance from events instead of storing it in a sink.
    return store.readModels.findInstanceById(ExplicitProjectionShipmentState, shipmentId);
}
```
