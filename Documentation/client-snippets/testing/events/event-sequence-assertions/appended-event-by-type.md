```typescript
import { EventScenario } from '@cratis/chronicle/testing';

// The event types are defined in the tail sequence number example.
async function shouldAppendAnAuthorAndABook() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingSeqAssertAuthorRegistered, TestingSeqAssertBookAdded] } });
    await scenario.eventLog.append('author-1', new TestingSeqAssertAuthorRegistered('Jane Smith'));
    await scenario.eventLog.append('author-1', new TestingSeqAssertBookAdded('Clean Code'));

    const types = scenario.appendedEvents.map(event => event.eventType.id.value);
    if (!types.includes('testing-sequence-author-registered') || !types.includes('testing-sequence-book-added')) {
        throw new Error('Expected an author registration and a book addition');
    }
}
```
