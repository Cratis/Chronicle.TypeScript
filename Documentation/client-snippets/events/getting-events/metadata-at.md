```typescript
import { EventSequenceNumber, IEventSequence } from '@cratis/chronicle';

// Call only after your application authorizes access to these events.
async function readMetadata(eventSequence: IEventSequence): Promise<void> {
    const metadata = await eventSequence.getMetadataAt(new EventSequenceNumber(42n));
    if (metadata !== undefined) {
        console.log(`${metadata.eventStreamType}: ${metadata.causedBy.resolution}`);
    }

    const batch = await eventSequence.getMetadataAt([new EventSequenceNumber(42n), new EventSequenceNumber(43n)]);
    for (const entry of batch.values()) {
        console.log(`${entry.sequenceNumber.value}: ${entry.causedBy.name ?? 'Name unavailable'}`);
    }
}
```
