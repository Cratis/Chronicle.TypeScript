```typescript
import { AppendedEventWithResult, IEventLog, eventType } from '@cratis/chronicle';
import { EventScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType('append-collection-item-registered')
class AppendCollectionItemRegistered {
    @field(String) readonly name: string;
    constructor(name: string) { this.name = name; }
}

async function collectAppends(log: IEventLog, count: number, append: () => Promise<unknown>): Promise<AppendedEventWithResult[]> {
    // The feed belongs to this log instance. Subscribe before starting the operation.
    const iterator = log.appendOperations[Symbol.asyncIterator]();
    const read = async () => {
        const collected: AppendedEventWithResult[] = [];
        while (collected.length < count) {
            const batch = await iterator.next();
            if (batch.done) throw new Error('Append stream ended before the expected appends arrived');
            collected.push(...batch.value);
        }
        return collected;
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out waiting for appends')), 5000);
    });
    try {
        const [collected] = await Promise.race([Promise.all([read(), append()]), timeout]);
        return collected;
    } finally {
        clearTimeout(timer);
        await iterator.return?.();
    }
}

async function collectRegisteredItem() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [AppendCollectionItemRegistered] } });
    return collectAppends(scenario.eventLog, 1, () =>
        scenario.eventLog.append('item-1', new AppendCollectionItemRegistered('Widget')));
}
```
