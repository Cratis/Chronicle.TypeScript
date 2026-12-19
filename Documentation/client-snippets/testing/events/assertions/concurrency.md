```typescript
import { AppendResult } from '@cratis/chronicle';

function assertHasConcurrencyViolation(result: AppendResult) {
    if (!result.concurrencyViolation) throw new Error('Expected a concurrency violation');
}

function assertNoConcurrencyViolation(result: AppendResult) {
    if (result.concurrencyViolation) throw new Error('Expected no concurrency violation');
}
```
