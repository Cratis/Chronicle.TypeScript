```typescript
import { EventContext, EventForEventSourceId, eventType, handles, onceOnly, reactor } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class SideEffectsMemberBookReserved {
    @field(String) memberId = '';
    @field(String) isbn = '';
}

@reactor()
class SideEffectsReservationSubjectOverride {
    @onceOnly()
    @handles(SideEffectsMemberBookReserved)
    bookReserved(event: SideEffectsMemberBookReserved, context: EventContext): EventForEventSourceId {
        // Set the subject on the returned event without changing its event source.
        return {
            eventSourceId: context.eventSourceId,
            subject: event.memberId,
            event: new SideEffectsStockDecreased(event.isbn, 1)
        };
    }
}
```
