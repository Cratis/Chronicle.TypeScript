```typescript
import { eventStore, eventType, reactor } from '@cratis/chronicle';

@eventType()
class ConfiguredSourceUserInvited {
    userId = '';
}

@reactor()
class ConfiguredSourceUserInvitedReactor {
    async configuredSourceUserInvited(_event: ConfiguredSourceUserInvited): Promise<void> {}
}

// Call once during startup, before opening the client event store.
function configureInvitedReactorSource(hostEventStore: string): void {
    eventStore(hostEventStore)(ConfiguredSourceUserInvitedReactor);
}
```
