```typescript
import { IEventStore } from '@cratis/chronicle';

class RehearsalsSampleRegistration {
    constructor(private readonly store: IEventStore) {}

    async register(): Promise<void> {
        await this.store.branches!.registerRehearsal('Staging', false);
    }
}
```
