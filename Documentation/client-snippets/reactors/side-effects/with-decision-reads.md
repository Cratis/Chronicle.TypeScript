```typescript
import { EventContext, EventsWithDecisionReads, eventType, fromEvent, onceOnly, reactor, ReactorServices } from '@cratis/chronicle';

@eventType()
class DecisionReadsBookRestocked {
    constructor(readonly copies = 0) {}
}

@eventType()
class DecisionReadsBookReserved {
    constructor(readonly isbn = '') {}
}

@eventType()
class DecisionReadsReservationConfirmed {
    constructor(readonly isbn = '') {}
}

@fromEvent(DecisionReadsBookRestocked)
class DecisionReadsBookInventory {
    id = '';
    copies = 0;
}

@reactor()
class DecisionReadsReservationReactor {
    @onceOnly()
    async bookReserved(event: DecisionReadsBookReserved, context: EventContext, services: ReactorServices): Promise<EventsWithDecisionReads | void> {
        const decisions = services.eventStore.decisionReads;
        if (!decisions) throw new Error('Decision reads are unavailable');

        const inventory = await decisions.getDetached(DecisionReadsBookInventory, event.isbn);
        if ((inventory.instance?.copies ?? 0) === 0) return;

        return new EventsWithDecisionReads(
            [{ eventSourceId: context.eventSourceId, event: new DecisionReadsReservationConfirmed(event.isbn) }],
            [inventory]);
    }
}
```
