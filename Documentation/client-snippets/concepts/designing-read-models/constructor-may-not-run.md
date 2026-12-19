```typescript
import { field } from '@cratis/fundamentals';

class DesigningReadModelsLineItem {
    @field(String) readonly productName = '';
    @field(Number) readonly quantity = 0;
    @field(Number) readonly price = 0;
}

class DesigningReadModelsOrderSummary {
    @field(String) readonly id: string;
    @field(Array, { genericArguments: [DesigningReadModelsLineItem] })
    readonly lines: DesigningReadModelsLineItem[];

    constructor(id: string, lines: DesigningReadModelsLineItem[] | null) {
        this.id = id;
        // Don't rely on this: restoration can replace the default with a stored null.
        this.lines = lines ?? [];
    }
}
```
