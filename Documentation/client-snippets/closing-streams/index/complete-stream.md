```typescript
import { CompleteStreamError, IEventLog } from '@cratis/chronicle';

async function closeInvoiceStream(eventLog: IEventLog, invoiceStreamId: string): Promise<void> {
    const result = await eventLog.completeStream('invoices', invoiceStreamId);

    if (result.isSuccess) {
        console.log(`Stream closed at sequence number ${result.sequenceNumber.value}`);
    } else if (result.error === CompleteStreamError.AlreadyCompleted) {
        console.log('Stream is already closed');
    } else if (result.error === CompleteStreamError.DefaultStreamCannotBeCompleted) {
        console.log('The default stream cannot be closed');
    } else {
        console.log(`Failed to close stream: ${result.error}`);
    }
}
```
