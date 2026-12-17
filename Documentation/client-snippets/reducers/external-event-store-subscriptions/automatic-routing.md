```typescript
import { eventStore, eventType, handles, reducer } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
@eventStore('fulfillment-service')
class ExternalReducerShipmentDispatched {
    @field(String) readonly orderId: string;
    @field(String) readonly trackingNumber: string;

    constructor(orderId: string = '', trackingNumber: string = '') {
        this.orderId = orderId;
        this.trackingNumber = trackingNumber;
    }
}

class ExternalReducerFulfillmentStatus {
    status = '';
    trackingNumber = '';
}

@reducer('', undefined, ExternalReducerFulfillmentStatus)
class ExternalReducerFulfillmentStatusReducer {
    @handles(ExternalReducerShipmentDispatched)
    dispatched(event: ExternalReducerShipmentDispatched, _current: ExternalReducerFulfillmentStatus | undefined): ExternalReducerFulfillmentStatus {
        return { status: 'Dispatched', trackingNumber: event.trackingNumber };
    }
}
```
