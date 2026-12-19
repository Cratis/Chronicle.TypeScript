```typescript
import { Guid } from '@cratis/chronicle';

// Generate the string used as this book's event source ID.
function newTutorialBookId(): string {
    return Guid.create().toString();
}
```
