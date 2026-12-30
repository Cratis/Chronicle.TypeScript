```typescript
import { IEventStore } from '@cratis/chronicle';

class ExternalServicesManagedIdentity {
    constructor(private readonly store: IEventStore) {}

    async registerServices(): Promise<void> {
        // The Kernel acquires the token with its own identity, for the scope the operator approved.
        await this.store.externalServices.register('OrdersApi', builder => builder
            .http('https://orders.example.com')
            .withManagedIdentity('api://<orders-application-id>/.default'));

        // A user-assigned identity names its client id.
        await this.store.externalServices.register('BillingApi', builder => builder
            .http('https://billing.example.com')
            .withManagedIdentity('api://<billing-application-id>/.default', '<managed-identity-client-id>'));
    }
}
```
