```typescript
import { eventStore, eventType } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
@eventStore('fulfillment-service')
class SubscriptionsImplicitShipmentDispatched {
    @field(String) readonly orderId: string;
    @field(String) readonly trackingNumber: string;

    constructor(orderId: string = '', trackingNumber: string = '') {
        this.orderId = orderId;
        this.trackingNumber = trackingNumber;
    }
}

@eventType()
@eventStore('fulfillment-service')
class SubscriptionsImplicitShipmentFailed {
    @field(String) readonly orderId: string;
    @field(String) readonly reason: string;

    constructor(orderId: string = '', reason: string = '') {
        this.orderId = orderId;
        this.reason = reason;
    }
}
```
