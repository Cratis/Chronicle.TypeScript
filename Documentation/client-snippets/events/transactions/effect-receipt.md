```typescript
import { EffectReceiptsNotSupported, IEventStore, OccurrenceContext, eventType } from '@cratis/chronicle';

@eventType('stock-reserved')
class StockReserved {}

async function reserveStock(store: IEventStore, context: OccurrenceContext, sku: string) {
    const unit = store.unitOfWorkManager.begin();
    if (!unit.useEffectReceipt) throw new EffectReceiptsNotSupported();

    unit.useEffectReceipt(context.effectKey('reserve-stock'), { reserved: true });
    await store.eventLog.transactional.append(sku, new StockReserved());
    await unit.commit();
    return unit.effectReceipt;
}
```
