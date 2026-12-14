```typescript
import { IEventStore, ScheduledAppendState } from '@cratis/chronicle';

class TrialReport {
    constructor(private readonly eventStore: IEventStore) {}

    async report(vesselId: string): Promise<void> {
        const one = await this.eventStore.eventLog.getScheduledAppend(`trial:${vesselId}`);
        if (one?.state === ScheduledAppendState.failed) {
            console.log(`${one.key} failed after ${one.attempts} attempts: ${one.lastError}`);
        }

        const pending = await this.eventStore.eventLog.getScheduledAppends({ eventSourceId: vesselId, state: ScheduledAppendState.pending });
        for (const schedule of pending) {
            console.log(`${schedule.key} is due ${schedule.due?.toISOString()}`);
        }
    }
}
```
