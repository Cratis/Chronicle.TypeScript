```typescript
import { eventType } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class AccountOpened {
    @field(String) owner: string;
    @field(Number) initialBalance: number;

    constructor(owner: string, initialBalance: number) {
        this.owner = owner;
        this.initialBalance = initialBalance;
    }
}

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
```
