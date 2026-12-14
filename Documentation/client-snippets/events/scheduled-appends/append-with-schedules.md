```typescript
import { eventType, IEventStore, ScheduledAppendsNotSupported } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class TrialGrantedWithEnd {
    @field(Number) days: number;

    constructor(days: number) {
        this.days = days;
    }
}

@eventType()
class TrialExpiredWithEnd {
    @field(String) endsAt: string;

    constructor(endsAt: string) {
        this.endsAt = endsAt;
    }
}

class TrialGrantService {
    constructor(private readonly eventStore: IEventStore) {}

    async grantTrialWithEnd(vesselId: string, days: number): Promise<boolean> {
        const endsAt = new Date(Date.now() + days * 86_400_000);

        try {
            // Both are committed together: nothing is appended or scheduled unless this succeeds.
            const result = await this.eventStore.eventLog.appendManyWithSchedules(
                [{ eventSourceId: vesselId, event: new TrialGrantedWithEnd(days) }],
                // The key comes from the business meaning. Granting again replaces the pending end.
                [{ key: `trial:${vesselId}`, due: endsAt, eventSourceId: vesselId, event: new TrialExpiredWithEnd(endsAt.toISOString()) }]);

            return result.isSuccess;
        } catch (error) {
            // The connected kernel is too old; nothing was sent.
            if (error instanceof ScheduledAppendsNotSupported) return false;
            throw error;
        }
    }
}
```
