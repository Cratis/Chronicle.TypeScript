```typescript
import { eventType, fromEvent, setFrom, setValue } from '@cratis/chronicle';
import { ReadModelScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType()
class TestSliceBookBorrowed {
    @field(String) readonly borrowedBy: string;
    constructor(borrowedBy: string) { this.borrowedBy = borrowedBy; }
}

// TestSliceBookAdded is defined in the append example.
@fromEvent(TestSliceBookAdded)
class TestSliceBook {
    @field(String) id = '';
    @field(String) title = '';
    @field(Boolean) @setValue(TestSliceBookBorrowed, true) onLoan = false;
    @field(String) @setFrom(TestSliceBookBorrowed) borrowedBy = '';
}

async function shouldProjectBorrowedBook() {
    const scenario = new ReadModelScenario(TestSliceBook, {
        eventTypes: [TestSliceBookAdded, TestSliceBookBorrowed], reducers: [], projections: []
    });
    scenario.given.forEventSource('book-1').events(
        new TestSliceBookAdded('The Pragmatic Programmer', '978-0135957059'),
        new TestSliceBookBorrowed('Ada Lovelace')
    );

    const book = await scenario.instance;
    if (!book?.onLoan || book.borrowedBy !== 'Ada Lovelace') {
        throw new Error('Expected the book to be on loan to Ada Lovelace');
    }
}
```
