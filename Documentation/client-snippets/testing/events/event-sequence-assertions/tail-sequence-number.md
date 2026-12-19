```typescript
import { eventType } from '@cratis/chronicle';
import { EventScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType('testing-sequence-author-registered')
class TestingSeqAssertAuthorRegistered {
    @field(String) readonly name: string;
    constructor(name: string) { this.name = name; }
}

@eventType('testing-sequence-book-added')
class TestingSeqAssertBookAdded {
    @field(String) readonly title: string;
    constructor(title: string) { this.title = title; }
}

async function shouldHaveTailSequenceNumber() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestingSeqAssertAuthorRegistered, TestingSeqAssertBookAdded] } });
    await scenario.eventLog.append('author-1', new TestingSeqAssertAuthorRegistered('Jane Smith'));
    await scenario.eventLog.append('author-1', new TestingSeqAssertBookAdded('Clean Code'));

    const tail = await scenario.eventLog.getTailSequenceNumber();
    if (tail.value !== 1n) throw new Error('Expected the tail to be at position 1');
}
```
