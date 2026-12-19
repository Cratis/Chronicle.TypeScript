```typescript
import { eventType, handles, reactor } from '@cratis/chronicle';

@eventType('testing-pure-vibe-cancelled')
class TestingPureVibeCancelled {}

@reactor('testing-pure-cancellation')
class TestingPureCancellationReactor {
    // The caller supplies the read-model snapshot; this handler performs no lookup or write.
    constructor(private readonly attendees: { readonly host: string }) {}

    @handles(TestingPureVibeCancelled)
    vibeCancelled(_event: TestingPureVibeCancelled) {
        return { host: this.attendees.host };
    }
}

function shouldRequestNotificationForTheHost() {
    const reactor = new TestingPureCancellationReactor({ host: 'Ada' });
    const notification = reactor.vibeCancelled(new TestingPureVibeCancelled());
    if (notification.host !== 'Ada') throw new Error('Expected a notification for the host');
}
```
