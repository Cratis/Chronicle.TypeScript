```typescript
import { EventScenario } from '@cratis/chronicle/testing';

function assertFirstRegisteredAuthorName(scenario: EventScenario) {
    const event = scenario.appendedEvents.find(event => event.eventType.id.value === 'testing-sequence-author-registered');
    if (event?.content.name !== 'Jane Smith') throw new Error('Expected the first registered author to be Jane Smith');
}
```
