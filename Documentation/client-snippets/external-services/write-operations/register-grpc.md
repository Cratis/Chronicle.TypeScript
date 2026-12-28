```typescript
import { IEventStore } from '@cratis/chronicle';

class ExternalServicesWriteOperationsRegisterGrpc {
    constructor(private readonly store: IEventStore) {}

    async registerCustomers(): Promise<void> {
        await this.store.externalServices.register('Customers', builder => builder
            .grpc('https://customers.example.com')
            .allowWrites()
            .grpcUpsert('Put', 'customers.Customers/Put', 'id', 'customer')
            .grpcRemove('Delete', 'customers.Customers/Delete', 'id')
            .grpcRead('Get', 'customers.Customers/Get', 'id'));
    }
}
```
