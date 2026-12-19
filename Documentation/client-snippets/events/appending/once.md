```typescript
import { AppendOutcome, eventType, idempotentAppendsCapability, IEventLog } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class OrderPlacedOnce {
    @field(String) readonly customerId: string;
    @field(Number) readonly total: number;

    constructor(customerId: string, total: number) {
        this.customerId = customerId;
        this.total = total;
    }
}

class OnceCheckoutService {
    constructor(private readonly eventLog: IEventLog) {}

    async placeOrder(orderId: string, customerId: string, total: number): Promise<void> {
        if (!(await this.eventLog.hasKernelCapability?.(idempotentAppendsCapability))) {
            // Do not fall back to an unkeyed append.
            return;
        }

        // A retry of the same operation must reuse the key and the event content.
        const key = `place-order:${orderId}`;
        const result = await this.eventLog.appendOnce(orderId, new OrderPlacedOnce(customerId, total), key);

        if (result.hasIdempotencyConflicts) {
            // The key already identifies a different event. Do not retry with it.
            throw new Error('The order operation conflicts with an earlier append.');
        }
        if (!result.isSuccess) {
            throw new Error('The order was not appended.');
        }

        switch (result.outcome) {
            case AppendOutcome.appended:
                break; // This call wrote the event.
            case AppendOutcome.alreadyAppended:
            case AppendOutcome.alreadyAppendedAfterErasure:
                break; // An earlier call wrote the event; this call did not write it again.
        }
    }
}
```
