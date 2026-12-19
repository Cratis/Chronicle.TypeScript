```typescript
import { eventType, IEventStore } from '@cratis/chronicle';

@eventType()
class FluentReactorInvoiceIssued {
    customer = '';
    amount = 0;
}

@eventType()
class FluentReactorInvoicePaid {
    amount = 0;
}

interface FluentReactorInvoiceNotifications {
    issued(customer: string, amount: number): Promise<void>;
    paid(invoice: string, amount: number): Promise<void>;
}

async function registerInvoiceReactor(store: IEventStore, notifications: FluentReactorInvoiceNotifications): Promise<void> {
    await store.reactors.register('invoice-notifications', reactor => reactor
        .on(FluentReactorInvoiceIssued, event => notifications.issued(event.customer, event.amount))
        .on(FluentReactorInvoicePaid, (event, context) => notifications.paid(context.eventSourceId, event.amount)));
}
```
