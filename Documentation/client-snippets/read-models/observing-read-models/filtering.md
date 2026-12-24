```typescript
import { IEventStore } from '@cratis/chronicle';

async function subscribeToConfirmedOrders(store: IEventStore, signal: AbortSignal): Promise<void> {
    const watcher = store.readModels.createWatcher(Order, { signal });
    try {
        for await (const changeset of watcher) {
            // Filtering happens client-side, on each changeset.
            if (!changeset.removed && changeset.readModel.status === OrderStatus.Confirmed) {
                console.log(`Confirmed: ${changeset.key}`);
            }
        }
    } finally {
        watcher.dispose();
    }
}
```
