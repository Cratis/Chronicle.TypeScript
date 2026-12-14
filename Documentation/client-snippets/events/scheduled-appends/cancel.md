```typescript
import { IEventStore } from '@cratis/chronicle';

class TrialCancellation {
    constructor(private readonly eventStore: IEventStore) {}

    async cancel(vesselId: string): Promise<boolean> {
        const result = await this.eventStore.eventLog.cancelScheduledAppend(`trial:${vesselId}`);

        // Cancelled now or earlier: the event is guaranteed never to be appended by this schedule.
        // Delivered or delivering: it is too late.
        return result.isCancelled;
    }
}
```
