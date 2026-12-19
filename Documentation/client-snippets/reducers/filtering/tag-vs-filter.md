```typescript
import { eventSourceType, eventType, filterEventsByTag, reducer, tag } from '@cratis/chronicle';

@eventType()
class ReducersFilteringTagVsFilterOrderPlaced {
    totalAmount = 0;
}

class ReducersFilteringLabeledTotals {
    constructor(readonly count = 0, readonly total = 0) {}
}

class ReducersFilteringFilteredTotals {
    constructor(readonly count = 0, readonly total = 0) {}
}

// Labels appear on the reducer definition. They do not affect dispatch.
@reducer('', undefined, ReducersFilteringLabeledTotals)
@tag('reporting', 'premium')
class ReducersFilteringLabeledFulfillmentTotalsReducer {
    reducersFilteringTagVsFilterOrderPlaced(event: ReducersFilteringTagVsFilterOrderPlaced,
        current?: ReducersFilteringLabeledTotals): ReducersFilteringLabeledTotals {
        return new ReducersFilteringLabeledTotals((current?.count ?? 0) + 1, (current?.total ?? 0) + event.totalAmount);
    }
}

// The filters restrict which events the reducer receives.
@reducer('', undefined, ReducersFilteringFilteredTotals)
@filterEventsByTag('premium')
@eventSourceType('order')
class ReducersFilteringFilteredFulfillmentTotalsReducer {
    reducersFilteringTagVsFilterOrderPlaced(event: ReducersFilteringTagVsFilterOrderPlaced,
        current?: ReducersFilteringFilteredTotals): ReducersFilteringFilteredTotals {
        return new ReducersFilteringFilteredTotals((current?.count ?? 0) + 1, (current?.total ?? 0) + event.totalAmount);
    }
}
```
