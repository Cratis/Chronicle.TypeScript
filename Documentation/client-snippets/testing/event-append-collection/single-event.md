```typescript
import { EventSequenceNumber } from '@cratis/chronicle';

// collectRegisteredItem is defined in the scope lifetime example.
async function shouldCollectOneSuccessfulRegistration() {
    const collected = await collectRegisteredItem();
    const [registration] = collected;
    if (collected.length !== 1 || registration?.event.eventType.id.value !== 'append-collection-item-registered' ||
        !registration.result.isSuccess || registration.result.sequenceNumber.value === EventSequenceNumber.unset.value) {
        throw new Error('Expected one successful registration with an assigned sequence number');
    }
}
```
