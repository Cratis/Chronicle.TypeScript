```typescript
import { setFrom, setFromContext, setValue } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

class BookStatus {
    @setFromContext(BookRegistered, 'eventSourceId')
    @setFromContext(BookBorrowed, 'eventSourceId')
    @setFromContext(BookReturned, 'eventSourceId')
    id = '';

    @setFrom(BookRegistered, 'title')
    @field(String) title: string | null = null;

    @setFrom(BookRegistered, 'isbn')
    @field(String) isbn: string | null = null;

    @setValue(BookRegistered, false)
    @setValue(BookBorrowed, true)
    @setValue(BookReturned, false)
    isBorrowed = false;

    @setFrom(BookBorrowed, 'memberName')
    @setValue(BookRegistered, null)
    @setValue(BookReturned, null)
    @field(String) borrowedBy: string | null = null;
}
```
