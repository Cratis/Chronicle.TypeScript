```typescript
import { ConcurrencyScopeBuilder, eventType, IEventLog } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ConcurrencyMoneyDeposited {
    @field(Number) readonly amount: number;

    constructor(amount: number) {
        this.amount = amount;
    }
}

@eventType()
class ConcurrencyMoneyWithdrawn {
    @field(Number) readonly amount: number;

    constructor(amount: number) {
        this.amount = amount;
    }
}

class ConcurrencyAccountTransactionService {
    constructor(private readonly eventLog: IEventLog) {}

    async processTransaction(accountId: string, amount: number): Promise<void> {
        const concurrencyScope = new ConcurrencyScopeBuilder()
            .withEventSourceId()
            .withSequenceNumber(15n)
            .withEventStreamType('Transactions')
            .withEventType(ConcurrencyMoneyDeposited)
            .withEventType(ConcurrencyMoneyWithdrawn)
            .build();

        await this.eventLog.append(accountId, new ConcurrencyMoneyDeposited(amount), { concurrencyScope });
    }
}
```
