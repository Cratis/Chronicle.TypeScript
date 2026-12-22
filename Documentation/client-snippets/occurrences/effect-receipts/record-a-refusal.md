```typescript
import { EffectKey, EffectReceiptsNotSupported, IEventStore, Refused } from '@cratis/chronicle';

class OccurrencesEffectReceiptsRecordARefusal {
    constructor(private readonly store: IEventStore) {}

    async refuseReservation(occurrence: string, epoch: bigint): Promise<string> {
        const occurrences = this.store.occurrences;
        if (!occurrences) throw new EffectReceiptsNotSupported();

        const key = new EffectKey(occurrence, 'reserve-stock', { occurrenceId: occurrence, epoch });
        const existing = await occurrences.getEffectReceipt(key);
        if (existing) return existing.outcome.kind;

        const result = await occurrences.recordEffectReceipt(key, new Refused(['out of stock']), { retry: false });
        return result.receipt.outcome.kind;
    }
}
```
