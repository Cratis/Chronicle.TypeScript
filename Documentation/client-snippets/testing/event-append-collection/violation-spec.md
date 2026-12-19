```typescript
import { Guid } from '@cratis/chronicle';

// Uses the collection helper and unique-value artifacts from the preceding examples.
async function shouldCollectTheRejectedFollowUp(localTestStoreName: string) {
    const client = uniqueValueCollectionClient();
    try {
        const store = await client.getEventStore(localTestStoreName, `unique-values-${Guid.create()}`);
        await store.reactors.waitTillSubscribed('append-collection-unique-value');
        const uniqueValue = Guid.create().toString();
        const log = store.eventLog;
        const collected = await collectAppends(log, 4, async () => {
            await log.append(Guid.create().toString(), new AppendCollectionUniqueValueRecorded(uniqueValue));
            await log.append(Guid.create().toString(), new AppendCollectionUniqueValueRecorded(uniqueValue));
        });
        const rejected = collected.find(entry => entry.event.eventType.id.value === 'append-collection-unique-value-follow-up' &&
            entry.result.constraintViolations.length > 0);
        if (!rejected || rejected.result.isSuccess || rejected.event.content.uniqueValue !== uniqueValue) {
            throw new Error('Expected the duplicate follow-up to be rejected by the unique constraint');
        }
    } finally {
        client.dispose();
    }
}
```
