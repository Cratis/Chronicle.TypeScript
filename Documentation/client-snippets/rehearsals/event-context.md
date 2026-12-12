```typescript
import { EventContext } from '@cratis/chronicle';

class RehearsalsSampleEventContext {
    describe(context: EventContext): string {
        if (context.branch) return `branch ${context.branch.name.value}/${context.branch.id.value}`;
        if (context.rehearsal) return `rehearsal ${context.rehearsal.value}`;
        return 'production';
    }
}
```
