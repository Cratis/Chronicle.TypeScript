```typescript
import { AppendedEventWithResult, EventSequenceNumber } from '@cratis/chronicle';
import { EventScenario } from '@cratis/chronicle/testing';

// TestingSeqAssertAuthorRegistered is defined in the tail sequence number example.
async function shouldAppendSuccessfulAuthorRegistration() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingSeqAssertAuthorRegistered] } });
    const authorId = 'author-1';
    const result = await scenario.eventLog.append(authorId, new TestingSeqAssertAuthorRegistered('Jane Smith'));
    const events = await scenario.eventLog.getFromSequenceNumber(EventSequenceNumber.first, authorId);
    const event = events.at(-1);
    if (!event) throw new Error('Expected an appended event');

    const collected: AppendedEventWithResult = { event, result };
    if (!collected.result.isSuccess || collected.event.context.eventSourceId !== authorId ||
        collected.event.eventType.id.value !== 'testing-sequence-author-registered' ||
        collected.event.content.name !== 'Jane Smith') {
        throw new Error('Expected a successful registration for this author');
    }
}
```
