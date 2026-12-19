```typescript
import { EventScenario } from '@cratis/chronicle/testing';

// TestingSeqAssertAuthorRegistered is defined in the tail sequence number example.
async function shouldRegisterEachAuthorForTheirOwnSource() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingSeqAssertAuthorRegistered] } });
    await scenario.eventLog.append('author-1', new TestingSeqAssertAuthorRegistered('Jane Smith'));
    await scenario.eventLog.append('author-2', new TestingSeqAssertAuthorRegistered('John Doe'));

    const janeEvents = await scenario.eventLog.getForEventSourceIdAndEventTypes('author-1', [TestingSeqAssertAuthorRegistered]);
    const johnEvents = await scenario.eventLog.getForEventSourceIdAndEventTypes('author-2', [TestingSeqAssertAuthorRegistered]);
    if (!janeEvents.some(event => event.context.sequenceNumber === 0n && event.content.name === 'Jane Smith') ||
        !johnEvents.some(event => event.content.name === 'John Doe')) {
        throw new Error('Expected each author to be registered under their own ID');
    }
}
```
