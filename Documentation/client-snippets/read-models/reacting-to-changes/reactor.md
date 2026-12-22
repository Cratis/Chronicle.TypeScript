```typescript
import { eventType, fromEvent, IReadModelReactor, readModelReactor, setFromContext } from '@cratis/chronicle';

@eventType()
class ReactingAccountOpened {
    name = '';
}

@fromEvent(ReactingAccountOpened)
class ReactingAccount {
    @setFromContext(ReactingAccountOpened, 'eventSourceId')
    id = '';
    name = '';
}

interface ReactingAccountMessages {
    sendWelcome(account: ReactingAccount): Promise<void>;
    sendUpdated(account: ReactingAccount): Promise<void>;
    sendClosed(account: ReactingAccount): Promise<void>;
}

// Supply messages via ChronicleOptions.readModelReactorActivator.
@readModelReactor(ReactingAccount)
class ReactingAccountNotifier implements IReadModelReactor<ReactingAccount> {
    constructor(private readonly messages: ReactingAccountMessages) {}

    added(account: ReactingAccount): Promise<void> {
        return this.messages.sendWelcome(account);
    }

    modified(account: ReactingAccount): Promise<void> {
        return this.messages.sendUpdated(account);
    }

    removed(account: ReactingAccount): Promise<void> {
        return this.messages.sendClosed(account);
    }
}
```
