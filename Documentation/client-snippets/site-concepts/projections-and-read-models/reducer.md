```typescript
import { EventContext, eventType, reducer } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class DepositMade {
    @field(Number) amount: number;

    constructor(amount: number) {
        this.amount = amount;
    }
}

@eventType()
class WithdrawalMade {
    @field(Number) amount: number;

    constructor(amount: number) {
        this.amount = amount;
    }
}

class AccountBalance {
    balance = 0;
    lastUpdated = new Date();
}

@reducer('', undefined, AccountBalance)
class AccountBalanceReducer {
    depositMade(event: DepositMade, current: AccountBalance | undefined, context: EventContext): AccountBalance {
        return { balance: (current?.balance ?? 0) + event.amount, lastUpdated: context.occurred };
    }

    withdrawalMade(event: WithdrawalMade, current: AccountBalance | undefined, context: EventContext): AccountBalance {
        return { balance: (current?.balance ?? 0) - event.amount, lastUpdated: context.occurred };
    }
}
```
