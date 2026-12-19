```typescript
import { eventType, unique } from '@cratis/chronicle';
import { EventScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType()
class TestSliceBookAdded {
    @field(String) readonly title: string;
    @field(String) @unique('TestSliceUniqueIsbn') readonly isbn: string;

    constructor(title: string, isbn: string) {
        this.title = title;
        this.isbn = isbn;
    }
}

async function shouldAddBook() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [TestSliceBookAdded] } });
    const result = await scenario.eventLog.append('book-1',
        new TestSliceBookAdded('The Pragmatic Programmer', '978-0135957059'));

    if (!result.isSuccess) throw new Error('Expected the book to be added');
}
```
