```typescript
import { eventType, Guid, AppendResult, IEventLog } from '@cratis/chronicle';
import { ConceptAs, field } from '@cratis/fundamentals';

class EventSourceIdCustomerId extends ConceptAs<string> {
    static readonly valueType = String;

    constructor(value: string) {
        super(value);
    }

    static newId(): EventSourceIdCustomerId {
        return new EventSourceIdCustomerId(Guid.create().toString());
    }
}

@eventType()
class EventSourceIdOrderPlaced {
    @field(EventSourceIdCustomerId) readonly customerId: EventSourceIdCustomerId;
    @field(Number) readonly total: number;

    constructor(customerId: EventSourceIdCustomerId, total: number) {
        this.customerId = customerId;
        this.total = total;
    }
}

class EventSourceIdOrderService {
    constructor(private readonly eventLog: IEventLog) {}

    placeOrder(total: number): Promise<AppendResult> {
        const customerId = EventSourceIdCustomerId.newId();

        // Keep the concept in the payload; pass its string value as the event source ID.
        return this.eventLog.append(customerId.value, new EventSourceIdOrderPlaced(customerId, total));
    }
}
```
