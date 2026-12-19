```typescript
import { EventScenario } from '@cratis/chronicle/testing';

function assertAuthorAndBookPositions(scenario: EventScenario) {
    const events = scenario.appendedEvents;
    if (!events.some(event => event.context.sequenceNumber === 0n && event.eventType.id.value === 'testing-sequence-author-registered') ||
        !events.some(event => event.context.sequenceNumber === 1n && event.eventType.id.value === 'testing-sequence-book-added')) {
        throw new Error('Expected an author at position 0 and a book at position 1');
    }
}
```
