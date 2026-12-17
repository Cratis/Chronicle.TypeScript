```typescript
import { IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';

class SubscriptionsImplicitFulfillmentReadModel {
    trackingNumber = '';
    status = '';
}

@projection('', SubscriptionsImplicitFulfillmentReadModel)
class SubscriptionsImplicitFulfillmentProjection implements IProjectionFor<SubscriptionsImplicitFulfillmentReadModel> {
    define(builder: IProjectionBuilderFor<SubscriptionsImplicitFulfillmentReadModel>): void {
        builder
            .from(SubscriptionsImplicitShipmentDispatched, _ => _
                .set(m => m.status).toValue('Dispatched'))
            .from(SubscriptionsImplicitShipmentFailed, _ => _
                .set(m => m.status).toValue('Failed'));
    }
}
```
