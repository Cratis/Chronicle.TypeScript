```typescript
import { eventType, IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
export class JoinAuditOrderPlaced {
    @field(String) productId = '';
}

@eventType()
export class JoinAuditProductRenamed {
    @field(String) name = '';
}

export class JoinAuditOrder {
    productId = '';
    productName = '';
    productRenamedAt = new Date();
}

@projection('', JoinAuditOrder)
export class JoinAuditOrderProjection implements IProjectionFor<JoinAuditOrder> {
    define(builder: IProjectionBuilderFor<JoinAuditOrder>): void {
        builder
            .from(JoinAuditOrderPlaced)
            .join(JoinAuditProductRenamed, join => join
                .on(model => model.productId)
                .set(model => model.productName).to(event => event.name)
                .set(model => model.productRenamedAt).toEventContextProperty('occurred'));
    }
}
```
