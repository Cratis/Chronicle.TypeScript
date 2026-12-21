```typescript
import { field } from '@cratis/fundamentals';
import { eventType, reactor } from '@cratis/chronicle';
import { ReactorScenario } from '@cratis/chronicle/testing';

class DestinationPaymentReceived {
    @field(Number) amount: number;
    constructor(amount: number = 0) { this.amount = amount; }
}
eventType('DestinationPaymentReceived')(DestinationPaymentReceived);
class DestinationPaymentRecorded {
    @field(Number) amount: number;
    constructor(amount: number = 0) { this.amount = amount; }
}
eventType('DestinationPaymentRecorded')(DestinationPaymentRecorded);
class DestinationReactor {
    destinationPaymentReceived(event: DestinationPaymentReceived) {
        return {
            eventSourceId: 'ledger', event: new DestinationPaymentRecorded(event.amount),
            eventSourceType: 'Ledger', eventStreamType: 'Payments', eventStreamId: 'monthly'
        };
    }
}
reactor('DestinationReactor')(DestinationReactor);

const destinationScenario = new ReactorScenario(DestinationReactor, {
    artifacts: { eventTypes: [DestinationPaymentReceived, DestinationPaymentRecorded] }, constraints: 'disabled'
});
await destinationScenario.when.forEventSource('customer-1').events(new DestinationPaymentReceived(100));

destinationScenario.shouldHaveProduced(DestinationPaymentRecorded, event => event.amount === 100);
const destination = destinationScenario.sideEffects[0].target;
if (destination.eventSourceId !== 'ledger' || destination.eventStreamType !== 'Payments' || destination.eventStreamId !== 'monthly') {
    throw new Error('Expected the produced event to carry its destination');
}
```
