```typescript
import { EventContext, EventForEventSourceId, handles, onceOnly, reactor } from '@cratis/chronicle';

@reactor()
class SideEffectsTenantStreamOverride {
    constructor(private readonly tenantId: string) {}

    @onceOnly()
    @handles(SideEffectsBookReserved)
    bookReserved(event: SideEffectsBookReserved, context: EventContext): EventForEventSourceId {
        // Set the stream on the returned event, using the tenant ID supplied by the artifact activator.
        return {
            eventSourceId: context.eventSourceId,
            eventStreamId: this.tenantId,
            event: new SideEffectsStockDecreased(event.isbn, 1)
        };
    }
}
```
