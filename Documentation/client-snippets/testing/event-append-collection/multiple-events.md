```typescript
import { eventType } from '@cratis/chronicle';
import { EventScenario } from '@cratis/chronicle/testing';
import { field } from '@cratis/fundamentals';

@eventType('append-collection-first-item-added')
class AppendCollectionFirstItemAdded {
    @field(String) readonly name: string;
    constructor(name: string) { this.name = name; }
}

@eventType('append-collection-second-item-added')
class AppendCollectionSecondItemAdded {
    @field(String) readonly name: string;
    constructor(name: string) { this.name = name; }
}

// collectAppends is defined in the scope lifetime example.
async function shouldCollectTheSecondItemByItsType() {
    const scenario = new EventScenario({ artifacts: { eventTypes: [AppendCollectionFirstItemAdded, AppendCollectionSecondItemAdded] } });
    const log = scenario.eventLog;
    const collected = await collectAppends(log, 2, async () => {
        await log.append('items-1', new AppendCollectionFirstItemAdded('Widget'));
        await log.append('items-1', new AppendCollectionSecondItemAdded('Gadget'));
    });
    const second = collected.find(entry => entry.event.eventType.id.value === 'append-collection-second-item-added');
    if (second?.event.content.name !== 'Gadget') throw new Error('Expected the second item to be Gadget');
}
```
