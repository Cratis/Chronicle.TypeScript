```typescript
import { EventContext, eventType, onceOnly, reactor, ReactorServices } from '@cratis/chronicle';

@eventType()
class ScopedReservationConfirmed {
    constructor(readonly isbn = '') {}
}

@reactor()
class ScopedReservationConfirmationReactor {
    @onceOnly()
    async sourceEventBookReserved(event: SourceEventBookReserved, context: EventContext, services: ReactorServices): Promise<void> {
        // Supply the scope to an explicit append, not a returned event.
        const eventSourceId = context.eventSourceId;
        const results = await services.eventStore.eventLog.appendMany(
            [{ eventSourceId, event: new ScopedReservationConfirmed(event.isbn) }],
            { concurrencyScopes: { [eventSourceId]: { sequenceNumber: context.sequenceNumber, eventSourceId: true } } });
        if (results.some(result => !result.isSuccess)) throw new Error('Could not append ReservationConfirmed');
    }
}
```
