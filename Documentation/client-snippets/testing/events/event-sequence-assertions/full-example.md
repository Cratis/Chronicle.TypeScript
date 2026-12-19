```typescript
import { eventType } from '@cratis/chronicle';
import { EventScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType()
class TestingSeqAssertLibraryCreated {
    @field(String) readonly name: string;
    constructor(name: string) { this.name = name; }
}

// The author and book event types are defined in the tail sequence number example.
async function shouldAppendAuthorAndBookInOrder() {
    const scenario = new EventScenario({
        artifacts: { eventTypes: [TestingSeqAssertLibraryCreated, TestingSeqAssertAuthorRegistered, TestingSeqAssertBookAdded] }
    });
    await scenario.given.forEventSource('library-1').events(new TestingSeqAssertLibraryCreated('Main Library'));
    await scenario.eventLog.append('library-1', new TestingSeqAssertAuthorRegistered('Jane Smith'));
    await scenario.eventLog.append('library-1', new TestingSeqAssertBookAdded('Clean Code'));

    // The seed occupies position 0, so the new events are at 1 and 2.
    const tail = await scenario.eventLog.getTailSequenceNumber();
    const [, author, book] = scenario.appendedEvents;
    if (tail.value !== 2n || author?.context.sequenceNumber !== 1n ||
        author.eventType.id.value !== 'testing-sequence-author-registered' || author.content.name !== 'Jane Smith' ||
        book?.context.sequenceNumber !== 2n || book.eventType.id.value !== 'testing-sequence-book-added' ||
        book.content.title !== 'Clean Code') {
        throw new Error('Expected the author registration at position 1 and the book addition at position 2');
    }
}
```
