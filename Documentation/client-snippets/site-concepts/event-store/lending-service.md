```typescript
import { eventType, IEventStore } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class BookBorrowed {
    @field(String) member: string;
    @field(Date) dueDate: Date;

    constructor(member: string, dueDate: Date) {
        this.member = member;
        this.dueDate = dueDate;
    }
}

class LendingService {
    constructor(private readonly store: IEventStore) {}

    lend(bookId: string, member: string, dueDate: Date) {
        return this.store.eventLog.append(bookId, new BookBorrowed(member, dueDate));
    }
}
```
