```typescript
// Export these types from the shared npm contracts package and import them in both services.
import { eventStore, eventType } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
@eventStore('fulfillment-service')
export class SubscriptionsImplicitPkgShipmentDispatched {
    @field(String) readonly orderId: string;
    @field(String) readonly trackingNumber: string;

    constructor(orderId: string, trackingNumber: string) {
        this.orderId = orderId;
        this.trackingNumber = trackingNumber;
    }
}

@eventType()
@eventStore('fulfillment-service')
export class SubscriptionsImplicitPkgShipmentFailed {
    @field(String) readonly orderId: string;
    @field(String) readonly reason: string;

    constructor(orderId: string, reason: string) {
        this.orderId = orderId;
        this.reason = reason;
    }
}
```
