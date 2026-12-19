```typescript
import { EventScenario } from '@cratis/chronicle/testing';

// TestingSeqAssertAuthorRegistered is defined in the tail sequence number example.
async function shouldMatchAuthorEvent() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingSeqAssertAuthorRegistered] } });
    await scenario.eventLog.append('author-1', new TestingSeqAssertAuthorRegistered('Jane Smith'));

    const matchesAuthor = (event: (typeof scenario.appendedEvents)[number]) =>
        event.eventType.id.value === 'testing-sequence-author-registered' && event.content.name === 'Jane Smith';

    if (!scenario.appendedEvents.some(matchesAuthor)) throw new Error('Expected any matching event');
    if (!scenario.appendedEvents.some(event => event.context.sequenceNumber === 0n && matchesAuthor(event))) {
        throw new Error('Expected a matching event at position 0');
    }
}
```
