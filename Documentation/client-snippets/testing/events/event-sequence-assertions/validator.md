```typescript
import { EventScenario } from '@cratis/chronicle/testing';

// TestingSeqAssertAuthorRegistered is defined in the tail sequence number example.
async function shouldHaveExpectedAuthorNameAtPosition() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingSeqAssertAuthorRegistered] } });
    await scenario.eventLog.append('author-1', new TestingSeqAssertAuthorRegistered('Jane Smith'));

    const event = scenario.appendedEvents.find(event => event.context.sequenceNumber === 0n);
    if (event?.eventType.id.value !== 'testing-sequence-author-registered' || event.content.name !== 'Jane Smith') {
        throw new Error('Expected Jane Smith to be registered at position 0');
    }
}
```
