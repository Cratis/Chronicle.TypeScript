```typescript
import { externalServiceSink } from '@cratis/chronicle';

@externalServiceSink('CustomersApi', {
    upsert: 'PutCustomer',
    read: 'GetCustomer',
    replay: 'disallowed'
})
class CustomerNoReplay {
    id = '';
    name = '';
}
```
