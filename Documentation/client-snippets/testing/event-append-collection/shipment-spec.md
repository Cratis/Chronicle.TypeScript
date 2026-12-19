```typescript
import { EventSequenceNumber, Guid } from '@cratis/chronicle';

// Uses the collection helper and shipment artifacts from the preceding examples.
async function shouldCollectTheScheduledShipment(localTestStoreName: string) {
    const client = shipmentCollectionClient();
    try {
        const store = await client.getEventStore(localTestStoreName, `shipment-${Guid.create()}`);
        await store.reactors.waitTillSubscribed('append-collection-shipment');
        const sourceId = Guid.create().toString();
        const log = store.eventLog;
        const collected = await collectAppends(log, 2, () =>
            log.append(sourceId, new AppendCollectionOrderPlaced('order-123')));
        const shipment = collected.find(entry => entry.event.eventType.id.value === 'append-collection-shipment-scheduled');
        if (shipment?.event.context.eventSourceId !== sourceId || shipment.event.content.orderId !== 'order-123' ||
            !shipment.result.isSuccess || shipment.result.sequenceNumber.value === EventSequenceNumber.unset.value) {
            throw new Error('Expected a successful shipment append for order-123');
        }
    } finally {
        client.dispose();
    }
}
```
