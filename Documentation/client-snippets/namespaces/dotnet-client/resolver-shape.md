```typescript
import { EventStoreNamespaceName, EventStoreNamespaceResolver } from '@cratis/chronicle';

const sampleNamespaceResolver: EventStoreNamespaceResolver = () => EventStoreNamespaceName.default;
```
