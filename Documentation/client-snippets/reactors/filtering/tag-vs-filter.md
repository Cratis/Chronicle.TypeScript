```typescript
import { eventSourceType, eventType, filterEventsByTag, reactor, tag } from '@cratis/chronicle';

@eventType()
class ReactorsFilteringTagVsFilterShipmentDispatched {
    trackingNumber = '';
}

// Labels appear on the reactor definition. They do not affect dispatch.
@reactor()
@tag('notifications', 'express')
class ReactorsFilteringLabeledShipmentNotifier {
    reactorsFilteringTagVsFilterShipmentDispatched(_event: ReactorsFilteringTagVsFilterShipmentDispatched): void {}
}

// These filters restrict the events dispatched to this reactor.
@reactor()
@filterEventsByTag('express')
@eventSourceType('shipment')
class ReactorsFilteringFilteredShipmentNotifier {
    reactorsFilteringTagVsFilterShipmentDispatched(_event: ReactorsFilteringTagVsFilterShipmentDispatched): void {}
}
```
