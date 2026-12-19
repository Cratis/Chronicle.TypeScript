```typescript
import { Guid } from '@cratis/chronicle';

function eventSourceIdFromGuid(id: Guid): string {
    return id.toString();
}

// Event source IDs are strings, so a natural key needs no conversion.
const eventSourceIdFromNaturalKey = 'order-42';

function generateEventSourceId(): string {
    return Guid.create().toString();
}
```
