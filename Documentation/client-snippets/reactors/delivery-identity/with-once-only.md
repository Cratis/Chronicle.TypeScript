```typescript
import { EventContext, eventType, onceOnly, reactor, ReactorDelivery, ReactorServices } from '@cratis/chronicle';

@eventType()
class OnceOnlyCustomerWelcomed {
    customerId = '';
}

interface OnceOnlyWelcomeMail {
    send(customerId: string): Promise<void>;
}

interface OnceOnlyDeliveryReceipts {
    hasCompleted(id: string): Promise<boolean>;
    complete(id: string): Promise<void>;
}

// Supply the mail sender and receipts via ChronicleOptions.artifactActivator.
@reactor()
class OnceOnlyWelcomeMailer {
    constructor(private readonly mail: OnceOnlyWelcomeMail, private readonly receipts: OnceOnlyDeliveryReceipts) {}

    @onceOnly()
    async onceOnlyCustomerWelcomed(event: OnceOnlyCustomerWelcomed, _context: EventContext,
        _services: ReactorServices, delivery: ReactorDelivery): Promise<void> {
        if (await this.receipts.hasCompleted(delivery.id)) return;

        // Replay is skipped, but a failure between sending and recording can still duplicate mail.
        await this.mail.send(event.customerId);
        await this.receipts.complete(delivery.id);
    }
}
```
