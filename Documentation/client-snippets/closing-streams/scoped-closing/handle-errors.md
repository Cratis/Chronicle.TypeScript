```typescript
import { CompleteStreamError, IEventLog } from '@cratis/chronicle';

async function closeStream(eventLog: IEventLog, eventStreamType: string, eventStreamId: string): Promise<string> {
    const result = await eventLog.completeStream(eventStreamType, eventStreamId);

    if (result.isSuccess) {
        return `Closed at ${result.sequenceNumber.value}`;
    }

    switch (result.error) {
        case CompleteStreamError.AlreadyCompleted:
            return 'Already closed by an earlier manual close';
        case CompleteStreamError.DefaultStreamCannotBeCompleted:
            return 'The default stream cannot be closed on its own';
        default:
            return `Not closed: ${result.error}`;
    }
}
```
