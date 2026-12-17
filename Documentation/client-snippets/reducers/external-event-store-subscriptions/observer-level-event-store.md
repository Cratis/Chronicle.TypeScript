```typescript
import { eventStore, eventType, handles, reducer } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ExternalReducerUserInvited {
    @field(String) readonly userId: string;

    constructor(userId: string = '') {
        this.userId = userId;
    }
}

class ExternalReducerUserTotals {
    count = 0;
}

@reducer('', undefined, ExternalReducerUserTotals)
@eventStore('identity-service')
class ExternalReducerUserTotalsReducer {
    @handles(ExternalReducerUserInvited)
    invited(_event: ExternalReducerUserInvited, current: ExternalReducerUserTotals | undefined): ExternalReducerUserTotals {
        return { count: (current?.count ?? 0) + 1 };
    }
}
```
