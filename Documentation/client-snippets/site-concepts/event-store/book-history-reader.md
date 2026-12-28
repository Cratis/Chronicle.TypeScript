```typescript
import { IEventStore } from '@cratis/chronicle';

class BookHistoryReader {
    constructor(private readonly store: IEventStore) {}

    getBorrowings(bookId: string) {
        return this.store.eventLog.getForEventSourceIdAndEventTypes(bookId, [BookBorrowed]);
    }
}
```
