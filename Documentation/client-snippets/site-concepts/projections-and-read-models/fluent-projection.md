```typescript
import { IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';

@projection('', BookStatus)
class BookStatusProjection implements IProjectionFor<BookStatus> {
    define(builder: IProjectionBuilderFor<BookStatus>): void {
        builder
            .from(BookRegistered, _ => _
                .set(m => m.id).toEventSourceId()
                .set(m => m.title).to(e => e.title)
                .set(m => m.isbn).to(e => e.isbn)
                .set(m => m.isBorrowed).toValue(false)
                .set(m => m.borrowedBy).toValue(null))
            .from(BookBorrowed, _ => _
                .set(m => m.id).toEventSourceId()
                .set(m => m.isBorrowed).toValue(true)
                .set(m => m.borrowedBy).to(e => e.memberName))
            .from(BookReturned, _ => _
                .set(m => m.id).toEventSourceId()
                .set(m => m.isBorrowed).toValue(false)
                .set(m => m.borrowedBy).toValue(null));
    }
}
```
