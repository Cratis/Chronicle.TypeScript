```typescript
import { EventForEventSourceId, eventType, readModelReactor } from '@cratis/chronicle';

@eventType()
class ReactingAccountFlagged {
    constructor(readonly accountId = '') {}
}

@readModelReactor(ReactingAccount)
class ReactingAccountReviewer {
    modified(account: ReactingAccount): EventForEventSourceId {
        // Target the account's event source explicitly; the changeset key may not be an event source ID.
        return { eventSourceId: account.id, event: new ReactingAccountFlagged(account.id) };
    }
}
```
