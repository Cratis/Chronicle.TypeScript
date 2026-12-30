```typescript
import { IEventStore } from '@cratis/chronicle';

class ExternalServicesWriteOperationsRegisterHttpIdempotency {
    constructor(private readonly store: IEventStore) {}

    async registerOrdersApi(): Promise<void> {
        await this.store.externalServices.register('OrdersApi', builder => builder
            .http('https://orders.example.com')
            .allowWrites()

            // A POST is not idempotent by its verb; the service honors the Idempotency-Key header, so say so.
            .httpPostUpsert('CreateOrder', '/orders/{key}', operation => operation.idempotent())

            // A DELETE is idempotent by its verb; this service appends to an audit trail, so it is not.
            .httpDeleteRemove('CancelOrder', '/orders/{key}', operation => operation.notIdempotent())
            .httpGetRead('GetOrder', '/orders/{key}'));
    }
}
```
