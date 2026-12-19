```typescript
import { eventType, IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class DecEventContextUserActionForKey {
    @field(String) userId = '';
    @field(String) actionType = '';
}

class DecEventContextEventLogKey {
    @field(Date) date = new Date(0);
    @field(Number) sequenceNumber: bigint = 0n;
}

class DecEventContextEventLogEntry {
    @field(DecEventContextEventLogKey) id = new DecEventContextEventLogKey();
    @field(String) userId = '';
    @field(String) actionType = '';
}

@projection('', DecEventContextEventLogEntry)
class DecEventContextEventLogProjection implements IProjectionFor<DecEventContextEventLogEntry> {
    define(builder: IProjectionBuilderFor<DecEventContextEventLogEntry>): void {
        builder.from(DecEventContextUserActionForKey, from => from
            .usingCompositeKey<DecEventContextEventLogKey>(key => key
                .set(part => part.date).toEventContextProperty('occurred')
                .set(part => part.sequenceNumber).toEventContextProperty('sequenceNumber')));
    }
}
```
