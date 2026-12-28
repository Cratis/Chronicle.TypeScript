```typescript
import { eventType, fromEvent, setFromContext } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
export class MbSourceOrderPlaced {
    @field(String) readonly customerName: string;

    constructor(customerName: string) {
        this.customerName = customerName;
    }
}

@fromEvent(MbSourceOrderPlaced)
export class MbSourceOrderReference {
    @setFromContext(MbSourceOrderPlaced, 'eventSourceId')
    source = '';
}
```
