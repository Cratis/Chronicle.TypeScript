```typescript
import { EventContext, eventStore, eventType, reactor } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ExternalEventStoreUserInvited {
    @field(String) readonly userId: string;

    constructor(userId: string = '') {
        this.userId = userId;
    }
}

@reactor()
@eventStore('identity-service')
class ExternalEventStoreUserInvitedReactor {
    async invited(_event: ExternalEventStoreUserInvited, _context: EventContext): Promise<void> {}
}
```
