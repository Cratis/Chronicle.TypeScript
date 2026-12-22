```typescript
import { DecisionRead, eventType, fromEvent, IEventStore } from '@cratis/chronicle';

@eventType()
class DetachedDecisionOrderPlaced {
    placed = true;
}

@fromEvent(DetachedDecisionOrderPlaced)
class DetachedDecisionOrderEligibility {
    id = '';
    placed = false;
}

async function placeOrderFromDetachedRead(store: IEventStore, orderId: string,
    canPlace: (read: DecisionRead<DetachedDecisionOrderEligibility>) => boolean) {
    const decisions = store.decisionReads;
    if (!decisions) throw new Error('Decision reads are unavailable');

    const read = await decisions.getDetached(DetachedDecisionOrderEligibility, orderId);
    // The policy can inspect read.exists, including the absent case.
    if (!canPlace(read)) return { status: 'denied' } as const;

    const result = await decisions.appendMany(store.eventLog, [
        { eventSourceId: orderId, event: new DetachedDecisionOrderPlaced() }
    ], [read]);
    if (result.conflicts.length) {
        // Read and decide again before trying another append.
        return { status: 'conflict', conflicts: result.conflicts } as const;
    }
    if (!result.isSuccess) return { status: 'failed', result } as const;
    return { status: 'placed' } as const;
}
```
