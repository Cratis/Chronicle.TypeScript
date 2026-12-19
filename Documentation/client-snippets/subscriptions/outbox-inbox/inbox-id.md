```typescript
import { EventSequenceId } from '@cratis/chronicle';

// The sequence ID is "inbox-source-event-store".
const sourceEventStoreInboxId = new EventSequenceId(`${EventSequenceId.inboxPrefix}source-event-store`);
```
