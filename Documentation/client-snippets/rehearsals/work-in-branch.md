```typescript
import { BranchLease, eventType, IBranch, IEventStore } from '@cratis/chronicle';

@eventType()
class RehearsalsSamplePriceChanged {
    price = 0;
}

class RehearsalsSamplePriceSimulation {
    constructor(private readonly store: IEventStore) {}

    async simulate(simulationId: string, productId: string, price: number): Promise<IBranch> {
        const lease = new BranchLease(4 * 60 * 60 * 1000, 24 * 60 * 60 * 1000);
        const branch = await this.store.branches!.start('Simulation', simulationId, lease, { tags: ['pricing'] });

        const simulation = await branch.getEventStore();
        await simulation.eventLog.append(productId, Object.assign(new RehearsalsSamplePriceChanged(), { price }));
        return branch;
    }
}
```
