```typescript
import { IEventStore } from '@cratis/chronicle';

class ExternalServicesWriteOperationsRegisterHttp {
    constructor(private readonly store: IEventStore) {}

    async registerCustomersApi(): Promise<void> {
        await this.store.externalServices.register('CustomersApi', builder => builder
            .http('https://api.example.com')
            .withBearerToken('token')
            .allowWrites()
            .httpUpsert('PutCustomer', 'PUT', '/customers/{key}')
            .httpRemove('DeleteCustomer', 'DELETE', '/customers/{key}', operation => operation.withHeader('X-Reason', 'sync').withoutBody())
            .httpRead('GetCustomer', 'GET', '/customers/{key}'));
    }
}
```
