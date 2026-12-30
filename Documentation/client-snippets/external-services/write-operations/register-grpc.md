```typescript
import { IEventStore } from '@cratis/chronicle';

class ExternalServicesWriteOperationsRegisterGrpc {
    constructor(private readonly store: IEventStore) {}

    async registerCustomers(): Promise<void> {
        await this.store.externalServices.register('Customers', builder => builder
            .grpc('https://customers.example.com')
            .allowWrites()

            // A gRPC method has no verb to imply it, so every write states whether repeating it is safe.
            .grpcUpsert('Put', 'customers.Customers/Put', 'id', 'idempotent', 'customer')
            .grpcRemove('Delete', 'customers.Customers/Delete', 'id', 'idempotent')
            .grpcRead('Get', 'customers.Customers/Get', 'id'));
    }
}
```
