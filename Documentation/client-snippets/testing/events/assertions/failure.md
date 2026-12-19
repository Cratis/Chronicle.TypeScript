```typescript
import { EventScenario } from '@cratis/chronicle/testing';

// TestingAssertionsAuthorRegistered is defined in the happy-path example.
async function shouldRejectDuplicateAuthorName() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingAssertionsAuthorRegistered] } });
    await scenario.given.forEventSource('author-1').events(new TestingAssertionsAuthorRegistered('Jane Smith'));

    const result = await scenario.eventLog.append('author-2', new TestingAssertionsAuthorRegistered('Jane Smith'));
    if (result.isSuccess) throw new Error('Expected the duplicate author name to be rejected');
}
```
