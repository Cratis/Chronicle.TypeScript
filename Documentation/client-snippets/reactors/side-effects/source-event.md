```typescript
import { eventType } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class SourceEventBookReserved {
    @field(String) readonly memberId: string;
    @field(String) readonly isbn: string;

    constructor(memberId = '', isbn = '') {
        this.memberId = memberId;
        this.isbn = isbn;
    }
}
```
