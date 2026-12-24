```typescript
import { eventType, IProjectionBuilderFor, IProjectionFor, projection } from '@cratis/chronicle';
import { field } from '@cratis/fundamentals';

@eventType()
export class ScopedAddressOrderPlaced {
    @field(String) readonly customerName: string;

    constructor(customerName: string) {
        this.customerName = customerName;
    }
}

@eventType()
export class ScopedAddressProductRegistered {
    @field(String) readonly name: string;

    constructor(name: string) {
        this.name = name;
    }
}

export class ScopedAddress {
    name = '';
}

export class ScopedAddressOrder {
    billingAddress?: ScopedAddress;
    shippingAddress?: ScopedAddress;
}

@projection('', ScopedAddressOrder)
export class ScopedAddressOrderProjection implements IProjectionFor<ScopedAddressOrder> {
    define(builder: IProjectionBuilderFor<ScopedAddressOrder>): void {
        builder
            .from(ScopedAddressOrderPlaced)
            // The same ScopedAddress type carries a different mapping in each nested scope.
            .nested<ScopedAddress>(model => model.billingAddress, nested => nested
                .from(ScopedAddressOrderPlaced, from => from.set(address => address.name).to(event => event.customerName)))
            .nested<ScopedAddress>(model => model.shippingAddress, nested => nested
                .from(ScopedAddressProductRegistered, from => from.set(address => address.name).to(event => event.name)));
    }
}
```
