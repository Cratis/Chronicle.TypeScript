```typescript
import { IEventStore } from '@cratis/chronicle';

class ExternalServicesWriteOperationsRegisterHttp {
    constructor(private readonly store: IEventStore) {}

    async registerCustomersApi(): Promise<void> {
        await this.store.externalServices.register('CustomersApi', builder => builder
            .http('https://api.example.com')
            .withBearerToken('token')
            .allowWrites()
            .httpPutUpsert('PutCustomer', '/customers/{key}')
            .httpDeleteRemove('DeleteCustomer', '/customers/{key}', operation => operation.withHeader('X-Reason', 'sync').withoutBody())
            .httpGetRead('GetCustomer', '/customers/{key}'));
    }
}
```
