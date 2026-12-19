```typescript
import { childrenFrom, eventType, fromEvent } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class EmptyChildrenOrderPlaced {
    customer = '';
}

@eventType()
class EmptyChildrenLineItemAdded {
    itemId = '';
    productName = '';
    quantity = 0;
}

class EmptyChildrenLineItem {
    id = '';
    productName = '';
    quantity = 0;
}

@fromEvent(EmptyChildrenOrderPlaced)
class EmptyChildrenOrder {
    id = '';
    customer = '';

    // The SDK preserves the initializer when a stored model omits lines.
    @childrenFrom(EmptyChildrenLineItemAdded, { childType: EmptyChildrenLineItem, key: 'itemId' })
    lines: EmptyChildrenLineItem[] = [];
}

@fromEvent(EmptyChildrenOrderPlaced)
class EmptyChildrenDraftOrder {
    id = '';
    customer = '';

    // An omitted field stays null; a stored empty array still reads back as [].
    @field(Array, { genericArguments: [EmptyChildrenLineItem] })
    @childrenFrom(EmptyChildrenLineItemAdded, { childType: EmptyChildrenLineItem, key: 'itemId' })
    lines: EmptyChildrenLineItem[] | null = null;
}
```
