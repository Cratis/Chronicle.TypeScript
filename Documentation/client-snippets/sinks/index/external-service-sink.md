```typescript
import { externalServiceSink } from '@cratis/chronicle';

@externalServiceSink('CustomersApi', {
    upsert: 'PutCustomer',
    remove: 'DeleteCustomer',
    read: 'GetCustomer',
    replay: 'allowed'
})
class Customer {
    id = '';
    name = '';
}
```
