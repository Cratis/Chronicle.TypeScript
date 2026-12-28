```typescript
import { eventType, IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
class ChildAuditOrderPlaced {
    @field(String) readonly customerName: string;

    constructor(customerName: string) {
        this.customerName = customerName;
    }
}

@eventType()
class ChildAuditItemAddedToOrder {
    @field(String) readonly productId: string;
    @field(Number) readonly quantity: number;

    constructor(productId: string, quantity: number) {
        this.productId = productId;
        this.quantity = quantity;
    }
}

@eventType()
class ChildAuditProductRenamed {
    @field(String) readonly name: string;

    constructor(name: string) {
        this.name = name;
    }
}

class ChildAuditLine {
    productId = '';
    quantity = 0;
    productName = '';
    lastUpdated = new Date();
}

class ChildAuditOrder {
    customerName = '';
    lines: ChildAuditLine[] = [];
}

@projection('', ChildAuditOrder)
class ChildAuditOrderProjection implements IProjectionFor<ChildAuditOrder> {
    define(builder: IProjectionBuilderFor<ChildAuditOrder>): void {
        builder
            .from(ChildAuditOrderPlaced)
            .children<ChildAuditLine>(model => model.lines, children => children
                .identifiedBy(line => line.productId)
                .from(ChildAuditItemAddedToOrder, from => from
                    .usingKey(event => event.productId)
                    .usingParentKeyFromContext('eventSourceId'))
                .fromEvery(every => every.set(line => line.lastUpdated).toEventContextProperty('occurred'))
                .join(ChildAuditProductRenamed, join => join.set(line => line.productName).to(event => event.name)));
    }
}
```
