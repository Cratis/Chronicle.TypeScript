```typescript
import { eventType, IEventStore, ScheduleAppendStatus, ScheduledAppendsNotSupported } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class TrialEnded {
    @field(String) endsAt: string;

    constructor(endsAt: string) {
        this.endsAt = endsAt;
    }
}

class TrialService {
    constructor(private readonly eventStore: IEventStore) {}

    async grantTrial(vesselId: string, days: number): Promise<void> {
        const endsAt = new Date(Date.now() + days * 86_400_000);

        try {
            // The key comes from the business meaning. Granting again replaces the pending schedule.
            const result = await this.eventStore.eventLog.scheduleAppend(
                `trial:${vesselId}`, endsAt, vesselId, new TrialEnded(endsAt.toISOString()));

            if (result.status === ScheduleAppendStatus.rejected) {
                console.log(result.errors.join(', '));
            }
        } catch (error) {
            // The connected kernel is too old; nothing was sent.
            if (!(error instanceof ScheduledAppendsNotSupported)) throw error;
        }
    }
}
```
