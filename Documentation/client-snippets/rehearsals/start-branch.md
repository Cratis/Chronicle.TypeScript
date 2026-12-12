```typescript
import { BranchLease, BranchStatus, IBranch, IEventStore } from '@cratis/chronicle';

const hour = 60 * 60 * 1000;
const day = 24 * hour;

class RehearsalsSampleSimulation {
    constructor(private readonly store: IEventStore) {}

    async start(simulationId: string): Promise<IBranch> {
        const lease = new BranchLease(2 * day, 7 * day);
        return this.store.branches!.start('Simulation', simulationId, lease, { tags: ['what-if'] });
    }

    async keepAlive(simulationId: string): Promise<void> {
        const branch = await this.store.branches!.get('Simulation', simulationId);
        if (branch && [BranchStatus.Active, BranchStatus.Expiring, BranchStatus.Expired].includes(branch.status)) {
            await branch.renew();
        }
    }
}
```
