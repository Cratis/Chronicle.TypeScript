```typescript
import { EventContext, eventType, reactor, runsInBranch } from '@cratis/chronicle';

@eventType()
class RehearsalsSampleQuoteRequested {
    amount = 0;
}

@reactor()
@runsInBranch('Simulation')
class RehearsalsSampleQuoteCalculator {
    async rehearsalsSampleQuoteRequested(event: RehearsalsSampleQuoteRequested, context: EventContext): Promise<void> {
        console.log(`Quote of ${event.amount} requested in branch ${context.branch?.name.value}`);
    }
}
```
