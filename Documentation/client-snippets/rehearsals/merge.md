```typescript
import { EventSequenceNumber, IEventStore } from '@cratis/chronicle';

class RehearsalsSampleMerging {
    constructor(private readonly store: IEventStore) {}

    async acceptSimulation(simulationId: string, accepted: EventSequenceNumber[]): Promise<void> {
        const branch = await this.store.branches!.get('Simulation', simulationId);
        await branch!.merge(accepted);
    }

    async promoteStaging(): Promise<void> {
        await this.store.branches!.mergeRehearsal('Staging');
    }
}
```
