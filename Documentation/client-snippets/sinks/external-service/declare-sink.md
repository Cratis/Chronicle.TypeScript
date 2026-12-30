```typescript
import { externalServiceSink } from '@cratis/chronicle';

@externalServiceSink('CustomersApi', {
    upsert: 'PutCustomer',
    remove: 'DeleteCustomer',
    read: 'GetCustomer'
})
class Customer {
    id = '';
    name = '';
}
```
