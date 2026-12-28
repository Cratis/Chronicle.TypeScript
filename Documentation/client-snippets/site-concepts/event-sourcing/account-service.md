```typescript
import { IEventStore } from '@cratis/chronicle';

class AccountService {
    constructor(private readonly store: IEventStore) {}

    async withdraw(accountId: string, amount: number): Promise<void> {
        const result = await this.store.eventLog.append(accountId, new WithdrawalMade(amount));

        if (!result.isSuccess) {
            // Decide whether to retry or surface a conflict to the caller.
        }
    }
}
```
