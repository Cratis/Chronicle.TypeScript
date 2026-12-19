```typescript
import { AppendResult } from '@cratis/chronicle';

function assertHasAppendErrors(result: AppendResult) {
    if (result.errors.length === 0) throw new Error('Expected append errors');
}

function assertNoAppendErrors(result: AppendResult) {
    if (result.errors.length !== 0) throw new Error('Expected no append errors');
}
```
